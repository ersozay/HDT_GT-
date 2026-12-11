#!/usr/bin/env bash
# Bağımsız FEM doğrulama ortamı (.venv_fem): Kratos GeoMechanics (PLAXIS benzeri),
# pyslope (Bishop LEM, Slide2 benzeri), gmsh. Ana .venv'e dokunmaz.
#
# macOS/arm64 notu: Kratos 10.4.4 uygulama tekerlekleri libKratosCore ve
# libstdc++/libgomp'un kendi kopyalarını taşıyor; çekirdek kopyayla birlikte
# iki kez yüklenince süreç sessizce çöküyor (exit 134). Kopyaları çekirdek
# dosyalara sembolik bağla değiştiriyoruz → tek kopya yüklenir.
set -euo pipefail
cd "$(dirname "$0")/.."

[ -d .venv_fem ] || python3 -m venv .venv_fem
.venv_fem/bin/pip install -q "KratosMultiphysics==10.4.4" "KratosGeoMechanicsApplication==10.4.4" \
  "KratosLinearSolversApplication==10.4.4" "KratosStructuralMechanicsApplication==10.4.4" \
  "gmsh==4.15.2" "pyslope==1.4.0" numpy scipy matplotlib pytest

SP=$(.venv_fem/bin/python -c "import sysconfig; print(sysconfig.get_paths()['purelib'])")
if [ "$(uname)" = "Darwin" ]; then
  for d in "$SP"/kratos*application.dylibs; do
    for f in "$d"/*.dylib; do
      [ -L "$f" ] && continue
      name=$(basename "$f")
      if [ -e "$SP/KratosMultiphysics/.libs/$name" ]; then
        ln -sf "$SP/KratosMultiphysics/.libs/$name" "$f"
      elif [ -e "$SP/KratosMultiphysics/.dylibs/$name" ]; then
        ln -sf "$SP/KratosMultiphysics/.dylibs/$name" "$f"
      fi
    done
  done
fi

.venv_fem/bin/python -c "import KratosMultiphysics.GeoMechanicsApplication as G; print('Kratos GeoMechanics OK:', hasattr(G, 'ApplyCPhiReductionProcess'))" 2>&1 | tail -1
