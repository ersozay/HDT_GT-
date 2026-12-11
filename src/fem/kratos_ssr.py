"""
Bağımsız FEM doğrulaması — Kratos Multiphysics GeoMechanicsApplication (Deltares).

PLAXIS'in "Safety" (φ–c indirgeme) fazının açık kaynak karşılığıdır:
  · Aşama 1 (gravity loading): lineer elastik zemin, yerçekimi tek adımda
  · Aşama 2 (c-φ reduction): Mohr-Coulomb (GeoMohrCoulombLawPlaneStrain),
    c_f = c'/SRF, tanφ_f = tanφ'/SRF adım adım artırılır; bir adım
    yakınsamazsa artım yarılanır. Artım 0.001'in altına inince Kratos son
    yakınsayan adımın güvenlik faktörünü verip durur → FS_Kratos.
  · 6 düğümlü üçgenler (UPwSmallStrainElement2D6N), ağ gmsh ile — kendi
    çözücümüzün (src/fem/ssr_fem.py, 8 düğümlü dörtgen, viskoplastik) ağından
    ve algoritmasından bağımsız.
  · Geometri herhangi bir kapalı poligon olabilir → DEM'den çıkarılmış gerçek
    yamaç profili de çözülebilir (`slope_polygon` idealize kesiti üretir).
  · Psödo-statik k_h: VOLUME_ACCELERATION = (k_h·g, −g) — yamaç aşağı +x.

Sınır: c-φ indirgeme SRF = 1'den yukarı başlar, bu yüzden yalnız FS ≥ 1 ölçülür.

Ortam: scripts/setup_fem_env.sh (.venv_fem; ana .venv'i etkilemez).
Birimler: arayüz kPa, kN/m³, m (ssr_fem ile aynı); Kratos'a SI (Pa, kg/m³) aktarılır.

Referans: Kratos GeoMechanicsApplication belgeleri,
  https://deltares.github.io/Kratos-GeoMechanicsApplication-Documentation/
"""
from __future__ import annotations

import json
import re
import subprocess
import sys
from dataclasses import dataclass
from pathlib import Path

import numpy as np

from src.fem.ssr_fem import SlopeGeometry, Material

G = 9.81


@dataclass
class KratosResult:
    fs: float
    nodes: np.ndarray            # (nn, 2)
    tris: np.ndarray             # (ne, 6) 0-tabanlı
    u_last: np.ndarray           # son yakınsayan adımda aşama-2 yer değiştirmesi (nn, 2)
    u_mech: np.ndarray           # son iki yakınsayan adım farkı → göçme mekanizması (nn, 2)
    history: list                # [(adım, SRF, maks |u| m)] yakınsayan adımlar (PLAXIS ΣMsf–u eğrisi)
    n_elems: int


# --------------------------------------------------------------------------- ağ
def slope_polygon(g: SlopeGeometry) -> list[tuple[float, float]]:
    """ssr_fem.SlopeGeometry ile aynı idealize kesit (saat yönü tersine)."""
    H, D = g.height, g.depth_factor
    x1 = g.crest_len; x2 = x1 + g.run
    toe = (D - 1.0) * H; crest = D * H
    if toe <= 1e-9:
        return [(0, 0), (x2, 0), (x1, crest), (0, crest)]
    L = x2 + g.toe_len
    return [(0, 0), (L, 0), (L, toe), (x2, toe), (x1, crest), (0, crest)]


def _mesh(pts, h: float):
    import gmsh
    gmsh.initialize(); gmsh.option.setNumber("General.Terminal", 0)
    try:
        gmsh.model.add("slope")
        tags = [gmsh.model.geo.addPoint(float(x), float(y), 0, h) for x, y in pts]
        lines = [gmsh.model.geo.addLine(tags[i], tags[(i + 1) % len(tags)]) for i in range(len(tags))]
        gmsh.model.geo.addPlaneSurface([gmsh.model.geo.addCurveLoop(lines)])
        gmsh.model.geo.synchronize()
        gmsh.model.mesh.generate(2); gmsh.model.mesh.setOrder(2)
        ntag, xyz, _ = gmsh.model.mesh.getNodes()
        _, _, enodes = gmsh.model.mesh.getElements(2)
    finally:
        gmsh.finalize()
    idx = {int(t): i for i, t in enumerate(ntag)}
    nodes = xyz.reshape(-1, 3)[:, :2]
    tris = np.array([idx[int(t)] for t in enodes[0]]).reshape(-1, 6)
    # saat yönü tersine sırala (det J > 0): köşeler 0,1,2; kenar ortaları 3(0-1),4(1-2),5(2-0)
    a, b, c = nodes[tris[:, 0]], nodes[tris[:, 1]], nodes[tris[:, 2]]
    neg = ((b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (c[:, 0] - a[:, 0])) < 0
    tris[neg] = tris[neg][:, [0, 2, 1, 5, 4, 3]]
    return nodes, tris


def _mesh_isolated(pts, h: float, out: Path):
    """gmsh, Kratos yüklü süreçte sessizce çöküyor (OpenMP çakışması) → ayrı süreçte ağ."""
    code = ("import sys, json, numpy as np; sys.path.insert(0, sys.argv[1]);"
            "from src.fem.kratos_ssr import _mesh;"
            "n, t = _mesh(json.loads(sys.argv[2]), float(sys.argv[3]));"
            "np.savez(sys.argv[4], nodes=n, tris=t)")
    root = str(Path(__file__).resolve().parents[2])
    pts = [[float(x), float(y)] for x, y in pts]
    subprocess.run([sys.executable, "-c", code, root, json.dumps(pts), str(h), str(out)], check=True)
    d = np.load(out)
    return d["nodes"], d["tris"]


def _write_mdpa(path: Path, nodes, tris):
    """Taban (y = min) iki yönde, yan sınırlar (x = min/max) yatayda tutulu."""
    tol = 1e-6
    base = np.where(np.abs(nodes[:, 1] - nodes[:, 1].min()) < tol)[0]
    side = np.where((np.abs(nodes[:, 0] - nodes[:, 0].min()) < tol) |
                    (np.abs(nodes[:, 0] - nodes[:, 0].max()) < tol))[0]
    allid = np.arange(len(nodes))

    def smp(name, nid, eid=()):
        s = [f"Begin SubModelPart {name}", "  Begin SubModelPartNodes"]
        s += [f"    {i + 1}" for i in nid]
        s += ["  End SubModelPartNodes", "  Begin SubModelPartElements"]
        s += [f"    {i + 1}" for i in eid]
        s += ["  End SubModelPartElements", "End SubModelPart", ""]
        return s

    out = ["Begin Properties 1", "End Properties", "", "Begin Nodes"]
    out += [f"  {i + 1} {x:.10g} {y:.10g} 0.0" for i, (x, y) in enumerate(nodes)]
    out += ["End Nodes", "", "Begin Elements UPwSmallStrainElement2D6N"]
    out += [f"  {e + 1} 1 " + " ".join(str(n + 1) for n in t) for e, t in enumerate(tris)]
    out += ["End Elements", ""]
    out += smp("Material_1", allid, range(len(tris)))
    out += smp("All_Nodes", allid) + smp("Base_Nodes", base) + smp("Side_Nodes", side)
    path.write_text("\n".join(out))


# --------------------------------------------------------------------------- girdi
def _materials(mat: Material, mohr_coulomb: bool) -> dict:
    v = {
        "GEO_DRAINAGE_TYPE": "CONSTANT_PW_FIELD",
        "DENSITY_SOLID": mat.gamma * 1e3 / G, "DENSITY_WATER": 1.0e3,
        "POROSITY": 0.0, "BULK_MODULUS_SOLID": 1.0e10, "BULK_MODULUS_FLUID": 2.2e9,
        "BIOT_COEFFICIENT": 1.0, "RETENTION_LAW": "SaturatedLaw", "SATURATED_SATURATION": 1.0,
        "YOUNG_MODULUS": mat.E * 1e3, "POISSON_RATIO": mat.nu,
    }
    law = "GeoLinearElasticPlaneStrain2DLaw"
    if mohr_coulomb:
        law = "GeoMohrCoulombLawPlaneStrain"
        v.update({"GEO_COHESION": mat.c * 1e3, "GEO_FRICTION_ANGLE": mat.phi_deg,
                  "GEO_DILATANCY_ANGLE": 0.0,      # ssr_fem ile aynı: ψ = 0
                  "GEO_ENABLE_TENSION_CUT_OFF": True,
                  # MC konisinin tepe noktası c/tanφ (indirgemede değişmez); c' = 0'da 0
                  "GEO_TENSILE_STRENGTH": mat.c * 1e3 / max(np.tan(np.deg2rad(mat.phi_deg)), 1e-6)})
    return {"properties": [{"model_part_name": "PorousDomain.Material_1", "properties_id": 1,
                            "Material": {"constitutive_law": {"name": law}, "Variables": v}}]}


def _vec(mp, var, active, fixed, value):
    p = {"model_part_name": f"PorousDomain.{mp}", "variable_name": var,
         "active": active, "value": value, "table": [0, 0, 0]}
    if fixed:
        p["is_fixed"] = fixed
    return {"python_module": "apply_vector_constraint_table_process",
            "kratos_module": "KratosMultiphysics.GeoMechanicsApplication",
            "process_name": "ApplyVectorConstraintTableProcess", "Parameters": p}


def _project(stage: int, kh: float, mesh_name: str, tol: float = 1e-2, max_it: int = 1000) -> dict:
    dry = {"process_name": "ApplyScalarConstraintTableProcess",
           "kratos_module": "KratosMultiphysics.GeoMechanicsApplication",
           "python_module": "apply_scalar_constraint_table_process",
           # freatik hat modelin çok altında → kuru (ssr_fem ile aynı, boşluk suyu yok)
           "Parameters": {"model_part_name": "PorousDomain.All_Nodes", "variable_name": "WATER_PRESSURE",
                          "first_reference_coordinate": [-1e4, -1e4, 0.0], "fluid_pressure_type": "Phreatic_Line",
                          "gravity_direction": 1, "is_fixed": True, "out_of_plane_direction": 2,
                          "second_reference_coordinate": [1e4, -1e4, 0.0], "specific_weight": 1.0e4,
                          "table": [0, 0]}}
    constraints = [_vec("Side_Nodes", "DISPLACEMENT", [True, False, False], [True, False, False], [0, 0, 0]),
                   _vec("Base_Nodes", "DISPLACEMENT", [True, True, False], [True, True, False], [0, 0, 0]),
                   dry]
    solver = {
        "solver_type": "U_Pw", "model_part_name": "PorousDomain", "domain_size": 2,
        "material_import_settings": {"materials_filename": f"Materials_stage{stage}.json"},
        "buffer_size": 2, "echo_level": 0, "clear_storage": False, "compute_reactions": False,
        "move_mesh_flag": False, "reform_dofs_at_each_step": False, "block_builder": True,
        "rotation_dofs": True, "reset_totals": stage == 1,
        "linear_solver_settings": {"solver_type": "LinearSolversApplication.sparse_lu", "scaling": True},
        "body_domain_sub_model_part_list": ["Material_1"], "problem_domain_sub_model_part_list": ["Material_1"],
    }
    if stage == 1:
        problem = {"start_time": -1e-6, "end_time": 0.0}
        solver.update({
            "model_import_settings": {"input_filename": mesh_name, "input_type": "mdpa"},
            "solution_type": "quasi_static", "scheme_type": "Newmark", "strategy_type": "linear",
            "convergence_criterion": "displacement_criterion",
            "displacement_relative_tolerance": 1e-4, "displacement_absolute_tolerance": 1e-9,
            "residual_relative_tolerance": 1e-4, "residual_absolute_tolerance": 1e-9,
            "time_stepping": {"time_step": 1e-6, "max_delta_time_factor": 1000},
            "min_iterations": 6, "max_iterations": 15, "number_cycles": 1,
            "reduction_factor": 0.5, "increase_factor": 1.0,
        })
    else:
        problem = {"start_time": 0.0, "end_time": 1000.0}
        solver.update({
            "model_import_settings": {"input_type": "use_input_model_part"},
            "solution_type": "Quasi-Static", "scheme_type": "Backward_Euler", "strategy_type": "line_search",
            "convergence_criterion": "residual_criterion",
            # PLAXIS varsayılanı "tolerated error" = 0.01
            "residual_relative_tolerance": tol, "residual_absolute_tolerance": 1e-3,
            # 10 çevrim: artım 0.1 → 0.1/2⁹ < 0.001 olana kadar yarılanabilir
            # Yakınsamama = göçme ölçütü G&L (1999) ile aynı: 1000 iterasyon. 100 iterasyonda
            # Newton yavaş yakınsamayı göçme sanıyor (G&L 1.30 vs 1.36; ID 1353 1.18 vs 1.95)
            "min_iterations": 6, "max_iterations": max_it, "number_cycles": 10,
            "reduction_factor": 0.5, "increase_factor": 1.0,
            "max_line_search_iterations": 5, "first_alpha_value": 0.5, "second_alpha_value": 1.0,
            "min_alpha": 0.1, "max_alpha": 2.0, "line_search_tolerance": 0.5,
            "time_stepping": {"time_step": 0.1, "max_delta_time_factor": 1, "minimum_allowable_value": 1e-9},
        })
        constraints.append({"python_module": "apply_c_phi_reduction_process",
                            "kratos_module": "KratosMultiphysics.GeoMechanicsApplication",
                            "process_name": "ApplyCPhiReductionProcess",
                            "Parameters": {"model_part_name": "PorousDomain.Material_1"}})
    return {"problem_data": {"problem_name": f"stage{stage}", "echo_level": 0, "parallel_type": "OpenMP",
                             "number_of_threads": 1, **problem},
            "solver_settings": solver,
            "processes": {"constraints_process_list": constraints,
                          "loads_process_list": [_vec("Material_1", "VOLUME_ACCELERATION", [True, True, False],
                                                      None, [kh * G, -G, 0.0])]},
            "output_processes": {}}


# --------------------------------------------------------------------------- çözüm
def run(geom, mat: Material, workdir: Path, kh: float = 0.0, h: float | None = None,
        tol: float = 1e-2, max_it: int = 1000) -> KratosResult:
    """
    Kratos ile c-φ indirgeme; FS ve son mekanizmayı döndürür.
    geom: SlopeGeometry (idealize) veya saat yönü tersine [(x, y), ...] poligon.
    """
    import KratosMultiphysics as KM
    import KratosMultiphysics.GeoMechanicsApplication  # noqa: F401  (değişkenleri kaydeder)
    from KratosMultiphysics.GeoMechanicsApplication import context_managers
    from KratosMultiphysics.GeoMechanicsApplication.geomechanics_analysis import GeoMechanicsAnalysis

    KM.Logger.GetDefaultOutput().SetSeverity(KM.Logger.Severity.WARNING)
    workdir = Path(workdir).resolve()      # Kratos çözüm sırasında cwd'yi değiştirir
    workdir.mkdir(parents=True, exist_ok=True)
    if isinstance(geom, SlopeGeometry):
        pts, h = slope_polygon(geom), h or geom.height / 8
    else:
        pts = geom
        h = h or float(np.ptp(np.asarray(pts)[:, 1])) / 12
    nodes, tris = _mesh_isolated(pts, h, workdir / "mesh.npz")
    _write_mdpa(workdir / "mesh.mdpa", nodes, tris)
    for s in (1, 2):
        (workdir / f"Materials_stage{s}.json").write_text(json.dumps(_materials(mat, s == 2), indent=1))
        (workdir / f"ProjectParameters_stage{s}.json").write_text(
            json.dumps(_project(s, kh, "mesh", tol, max_it), indent=1))

    PHI = KM.KratosGlobals.GetVariable("GEO_FRICTION_ANGLE")    # Python'a doğrudan açılmamış
    tan0 = np.tan(np.deg2rad(mat.phi_deg))
    snaps: list[tuple[float, np.ndarray]] = []

    class _Stage2(GeoMechanicsAnalysis):
        def FinalizeSolutionStep(self):
            super().FinalizeSolutionStep()
            mp = self._GetSolver().GetComputingModelPart()
            phi = next(iter(mp.Elements)).Properties[PHI]
            srf = tan0 / max(np.tan(np.deg2rad(phi)), 1e-12)
            u = np.array([[n.GetSolutionStepValue(KM.DISPLACEMENT_X), n.GetSolutionStepValue(KM.DISPLACEMENT_Y)]
                          for n in mp.Nodes])
            snaps.append((float(srf), u))

    model = KM.Model()
    msg = ""
    with context_managers.set_cwd_to(str(workdir)):
        for s, cls in ((1, GeoMechanicsAnalysis), (2, _Stage2)):
            prm = KM.Parameters((workdir / f"ProjectParameters_stage{s}.json").read_text())
            try:
                cls(model, prm).Run()
            except RuntimeError as e:          # aşama 2 göçme ile biter (beklenen)
                if s == 1:
                    raise
                msg = str(e)
    m = re.search(r"Final safety factor = ([0-9.eE+-]+)", msg)
    if not snaps:
        # Kratos bu durumda da "Final safety factor = 1" basar; bu bir ölçüm değil, FS ≤ ~1 demektir
        raise RuntimeError(f"Kratos c-φ: hiçbir indirgeme adımı yakınsamadı → FS ≤ ~1.0. {msg[:200]}")
    fs = float(m.group(1)) if m else snaps[-1][0]
    u_last = snaps[-1][1] if snaps else np.zeros_like(nodes)
    u_mech = u_last - snaps[-2][1] if len(snaps) > 1 else u_last
    return KratosResult(fs=fs, nodes=nodes, tris=tris, u_last=u_last, u_mech=u_mech,
                        history=[(i + 1, f, float(np.hypot(*u.T).max())) for i, (f, u) in enumerate(snaps)],
                        n_elems=len(tris))
