import "katex/dist/katex.min.css";
import { BlockMath, InlineMath } from "react-katex";
import { ReactNode } from "react";
import { Card, CardTitle } from "../components/Card";
import PipelineDiagram from "../components/PipelineDiagram";
import { useLang } from "../i18n";

function Section({
  step,
  title,
  hint,
  children,
}: {
  step: string;
  title: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <Card>
      <div className="mb-3 flex items-center gap-3">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-brand-600 text-sm font-bold text-white">
          {step}
        </span>
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            {title}
          </h3>
          {hint && (
            <p className="text-xs text-slate-500 dark:text-slate-400">{hint}</p>
          )}
        </div>
      </div>
      <div className="space-y-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
        {children}
      </div>
    </Card>
  );
}

/** Denklem kutusu — koyu/açık temada okunur, ortalanmış. */
function Eq({ children, note }: { children: string; note?: string }) {
  return (
    <div className="my-2 overflow-x-auto rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-700 dark:bg-slate-900/60">
      <BlockMath math={children} />
      {note && (
        <p className="mt-2 text-center text-xs text-slate-400 dark:text-slate-500">
          {note}
        </p>
      )}
    </div>
  );
}

function Sym({ children }: { children: string }) {
  return <InlineMath math={children} />;
}

export default function Methodology() {
  const { lang, t } = useLang();
  const en = lang === "en";
  return (
    <div className="space-y-6">
      {/* Başlık */}
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          {t("Yöntem & Denklemler", "Methodology & Equations")}
        </h1>
        <p className="mt-1 max-w-3xl text-sm text-slate-500 dark:text-slate-400">
          {en ? (
            <>
              Seismically triggered landslide susceptibility is computed with a hybrid of
              classical geotechnics (Mohr–Coulomb limit equilibrium + Newmark rigid block)
              and a physics-informed neural network (PINN). Below are the{" "}
              <span className="font-medium text-slate-700 dark:text-slate-200">
                actual source equations
              </span>{" "}
              that drive this application.
            </>
          ) : (
            <>
              Sismik tetiklemeli heyelan duyarlılığı; klasik jeoteknik (Mohr–Coulomb
              limit denge + Newmark rijit-blok) ile fizik-bilgili sinir ağının (PINN)
              hibrit birleşimiyle hesaplanır. Aşağıda, bu uygulamayı besleyen{" "}
              <span className="font-medium text-slate-700 dark:text-slate-200">
                gerçek kaynak denklemleri
              </span>{" "}
              verilmiştir.
            </>
          )}
        </p>
      </div>

      {/* CBS–Newmark–PINN entegrasyon diyagramı (danışman isteği 1) */}
      <Card>
        <CardTitle hint={t("CBS raster → fizik (kᵧ, Dₙ) → PINN → kritik PGA → harita", "GIS raster → physics (kᵧ, Dₙ) → PINN → critical PGA → map")}>
          {t("Entegrasyon Akışı (CBS + Newmark + PINN)", "Integration Flow (GIS + Newmark + PINN)")}
        </CardTitle>
        <PipelineDiagram />
      </Card>

      {/* 1 — Statik güvenlik katsayısı */}
      <Section
        step="1"
        title={t("Statik Güvenlik Katsayısı (Mohr–Coulomb, sonsuz şev)", "Static Factor of Safety (Mohr–Coulomb, infinite slope)")}
        hint="src/geomechanics/mohr_coulomb.py · StaticFS"
      >
        <p>
          {en ? (
            <>In the infinite-slope limit-equilibrium model, the ratio of resisting stress to
            shear stress on the slip surface gives the factor of safety (<Sym>{"FS"}</Sym>):</>
          ) : (
            <>Sonsuz-şev limit denge modelinde, kayma yüzeyindeki direnç
            gerilmesinin kayma gerilmesine oranı güvenlik katsayısını (
            <Sym>{"FS"}</Sym>) verir:</>
          )}
        </p>
        <Eq note={t(
          "c′ efektif kohezyon, φ′ efektif içsel sürtünme açısı, γ birim hacim ağırlık, z derinlik, θ şev eğimi, u boşluk suyu basıncı",
          "c′ effective cohesion, φ′ effective friction angle, γ unit weight, z depth, θ slope angle, u pore-water pressure",
        )}>
          {String.raw`FS = \frac{c' + \left(\gamma z\cos^{2}\theta - u\right)\tan\phi'}{\gamma z\,\sin\theta\,\cos\theta}`}
        </Eq>
        <p>
          {en ? (
            <><Sym>{"FS>1"}</Sym> means stable; <Sym>{"FS\\le 1"}</Sym> means the slope is unstable
            even under static conditions. The app's <em>“statically marginal”</em> warning comes from this condition.</>
          ) : (
            <><Sym>{"FS>1"}</Sym> stabil, <Sym>{"FS\\le 1"}</Sym> ise statik
            koşulda dahi kararsız şevi gösterir. Uygulamadaki{" "}
            <em>“statik sınırda”</em> uyarısı bu koşuldan üretilir.</>
          )}
        </p>
      </Section>

      {/* 2 — Dinamik / sözde-statik */}
      <Section
        step="2"
        title={t("Dinamik (Sözde-Statik) Güvenlik Katsayısı", "Dynamic (Pseudo-Static) Factor of Safety")}
        hint="src/geomechanics/mohr_coulomb.py · DynamicFS"
      >
        <p>
          {en ? (
            <>Earthquake acceleration is added as a pseudo-static force through the horizontal seismic
            coefficient <Sym>{"k_h = a_{max}/g = \\text{PGA}/g"}</Sym>:</>
          ) : (
            <>Deprem ivmesi, yatay sismik katsayı{" "}
            <Sym>{"k_h = a_{max}/g = \\text{PGA}/g"}</Sym> ile sözde-statik ek
            kuvvet olarak eklenir:</>
          )}
        </p>
        <Eq note={t("Yatay kuvvet hem kaydırıcı kuvveti artırır (payda) hem normal gerilmeyi azaltır (pay) → FS düşer", "The horizontal force both raises the driving force (denominator) and lowers the normal stress (numerator) → FS drops")}>
          {en
            ? String.raw`FS_{dyn} = \frac{c' + \left(\gamma z\cos^{2}\theta - k_h\,\gamma z\sin\theta\cos\theta - u\right)\tan\phi'}{\gamma z\,\sin\theta\,\cos\theta + k_h\,\gamma z\cos^{2}\theta}`
            : String.raw`FS_{din} = \frac{c' + \left(\gamma z\cos^{2}\theta - k_h\,\gamma z\sin\theta\cos\theta - u\right)\tan\phi'}{\gamma z\,\sin\theta\,\cos\theta + k_h\,\gamma z\cos^{2}\theta}`}
        </Eq>
      </Section>

      {/* 3 — Kritik ivme (akma) */}
      <Section
        step="3"
        title={t("Kritik (Akma) İvmesi kᵧ", "Critical (Yield) Acceleration kᵧ")}
        hint="src/geomechanics/mohr_coulomb.py · CriticalAcceleration"
      >
        <p>
          {en ? (
            <>The threshold acceleration at which the slope starts to slide (yield acceleration) follows
            from the condition <Sym>{"FS_{dyn}=1"}</Sym>:</>
          ) : (
            <>Şevin kaymaya başladığı eşik ivme (yield acceleration),{" "}
            <Sym>{"FS_{din}=1"}</Sym> koşulundan türetilir:</>
          )}
        </p>
        <Eq note={t("ky negatif çıkarsa 0’a kırpılır (statikçe zaten kararsız şev)", "If ky is negative it is clipped to 0 (slope already statically unstable)")}>
          {en
            ? String.raw`k_y = \left(FS_{static} - 1\right)\,\sin\theta \quad,\quad k_y \ge 0`
            : String.raw`k_y = \left(FS_{statik} - 1\right)\,\sin\theta \quad,\quad k_y \ge 0`}
        </Eq>
        <p>
          {en ? (
            <><Sym>{"k_y"}</Sym> (in <Sym>{"g"}</Sym>) is a direct measure of a slope's resistance to
            earthquakes; it is the input to the Newmark displacement integral.</>
          ) : (
            <><Sym>{"k_y"}</Sym> (birimi <Sym>{"g"}</Sym>), bir şevin depreme
            dayanımının doğrudan ölçüsüdür; Newmark deplasman entegralinin girdisidir.</>
          )}
        </p>
      </Section>

      {/* 4 — Newmark deplasmanı */}
      <Section
        step="4"
        title={t("Newmark Kalıcı Deplasmanı (Jibson 2007, Denk. 6)", "Newmark Permanent Displacement (Jibson 2007, Eq. 6)")}
        hint="src/geomechanics/newmark.py · NewmarkDisplacement"
      >
        <p>
          {en ? (
            <>In the rigid-block model, the permanent displacement <Sym>{"D_n"}</Sym> accumulated while{" "}
            <Sym>{"a_{max}>k_y"}</Sym> during shaking is estimated with the Jibson (2007) regression:</>
          ) : (
            <>Rijit-blok modelinde, sarsıntı boyunca <Sym>{"a_{max}>k_y"}</Sym>{" "}
            olan anlarda biriken kalıcı yer değiştirme <Sym>{"D_n"}</Sym>,
            Jibson (2007) regresyonuyla kestirilir:</>
          )}
        </p>
        <Eq note={t("Dn santimetre; oran r = ky/amax sayısal olarak [0.01, 1) aralığına kırpılır", "Dn in centimetres; the ratio r = ky/amax is numerically clipped to [0.01, 1)")}>
          {String.raw`\log_{10}(D_n) = 0.215 + \log_{10}\!\left[\left(1-\frac{k_y}{a_{max}}\right)^{2.341}\left(\frac{k_y}{a_{max}}\right)^{-1.438}\right]`}
        </Eq>
        <p>
          {en ? (
            <>If <Sym>{"a_{max}\\le k_y"}</Sym> the displacement is zero (no triggering).</>
          ) : (
            <><Sym>{"a_{max}\\le k_y"}</Sym> ise deplasman sıfırdır (tetiklenme yok).</>
          )}
        </p>
      </Section>

      {/* 4a — Ambraseys & Menu (1988) */}
      <Section
        step="4a"
        title={t("Alternatif Newmark Bağıntısı (Ambraseys & Menu 1988)", "Alternative Newmark Relation (Ambraseys & Menu 1988)")}
        hint="src/geomechanics/newmark.py · method='ambraseys1988'"
      >
        <p>
          {en ? (
            <>An independent empirical regression using the same yield-acceleration ratio
            (<Sym>{"r = k_y/a_{max}"}</Sym>). The difference between the two relations shows the{" "}
            <em>prediction band</em> (uncertainty) of the rigid-block estimate:</>
          ) : (
            <>Aynı akma-ivmesi oranını (<Sym>{"r = k_y/a_{max}"}</Sym>) kullanan,
            bağımsız bir ampirik regresyon. İki bağıntının farkı, rijit-blok
            kestiriminin <em>tahmin bandını</em> (belirsizliğini) gösterir:</>
          )}
        </p>
        <Eq note={t("Dn santimetre; Ambraseys & Menu (1988) tipik olarak Jibson'dan biraz daha büyük Dn verir", "Dn in centimetres; Ambraseys & Menu (1988) typically gives a slightly larger Dn than Jibson")}>
          {String.raw`\log_{10}(D_n) = 0.90 + \log_{10}\!\left[\left(1-r\right)^{2.53}\,r^{-1.09}\right]`}
        </Eq>
        <p>
          {en ? (
            <>In the app both curves are drawn together on the <span className="font-medium">Critical PGA</span>{" "}
            page; this was added at the advisor's suggestion.</>
          ) : (
            <>Uygulamada her iki eğri <span className="font-medium">Kritik PGA</span>{" "}
            sayfasında birlikte çizilir; danışmanın önerisiyle eklenmiştir.</>
          )}
        </p>
      </Section>

      {/* 4b — Arias yoğunluğu tabanlı Newmark */}
      <Section
        step="4b"
        title={t("Arias Yoğunluğu Tabanlı Newmark (Jibson 2007, Denk. 9–10)", "Arias Intensity-Based Newmark (Jibson 2007, Eqs. 9–10)")}
        hint="src/geomechanics/newmark.py · NewmarkDisplacementIa"
      >
        <p>
          {en ? (
            <>Arias intensity <Sym>{"I_a"}</Sym> combines the total energy content of ground motion
            (duration + amplitude) into a single measure:</>
          ) : (
            <>Arias yoğunluğu <Sym>{"I_a"}</Sym>, yer hareketinin toplam enerji
            içeriğini (süre + genlik) tek bir ölçüde birleştirir:</>
          )}
        </p>
        <Eq note={t("a(t) yer ivmesi zaman-serisi, Td sarsıntı süresi; birim m/s", "a(t) ground-acceleration time series, Td shaking duration; unit m/s")}>
          {String.raw`I_a = \frac{\pi}{2g}\int_{0}^{T_d} a(t)^{2}\,dt`}
        </Eq>
        <p>
          {en ? (
            <>Jibson (2007) expresses <Sym>{"D_n"}</Sym> in terms of both <Sym>{"I_a"}</Sym> and the yield
            acceleration — an energy-based estimate instead of PGA:</>
          ) : (
            <>Jibson (2007), <Sym>{"D_n"}</Sym>'i hem <Sym>{"I_a"}</Sym> hem de akma
            ivmesi cinsinden verir — PGA yerine enerji-tabanlı bir kestirim sağlar:</>
          )}
        </p>
        <Eq note={t("Denk. 9 · Ia m/s, ky g cinsinden (σ = 0.656); ID 1327 & 1353 için Ia–Dn eğrileri Kritik PGA figüründe", "Eq. 9 · Ia in m/s, ky in g (σ = 0.656); Ia–Dn curves for ID 1327 & 1353 are in the Critical PGA figure")}>
          {String.raw`\log_{10}(D_n) = 2.401\,\log_{10} I_a - 3.481\,\log_{10} k_y - 3.230`}
        </Eq>
        <Eq note={t("Denk. 10 · PGA biliniyorsa oran kullanılır (σ = 0.616); k_y ≥ a_max ise kayma yok", "Eq. 10 · used when PGA is known (σ = 0.616); no sliding if k_y ≥ a_max")}>
          {String.raw`\log_{10}(D_n) = 0.561\,\log_{10} I_a - 3.833\,\log_{10}\!\left(\frac{k_y}{a_{max}}\right) - 1.474`}
        </Eq>
        <p className="text-xs text-slate-400 dark:text-slate-500">
          {en ? (
            <>Note: the app's <Sym>{"I_a"}</Sym> curves are a <em>scenario sweep</em> (not an integral of
            the real Kahramanmaraş time series); they illustrate energy-sensitivity behaviour.</>
          ) : (
            <>Not: Uygulamadaki <Sym>{"I_a"}</Sym> eğrileri bir{" "}
            <em>senaryo taramasıdır</em> (Kahramanmaraş kaydının gerçek zaman-serisi
            entegrali değildir); enerji-duyarlılık davranışını göstermek içindir.</>
          )}
        </p>
      </Section>

      {/* 5 — Heyelan etiketi */}
      <Section
        step="5"
        title={t("Heyelan Etiketi (Eğitim Hedefi)", "Landslide Label (Training Target)")}
        hint="src/geomechanics/newmark.py · LandslideLabel"
      >
        <p>
          {en ? (
            <>The binary class label is produced with the critical displacement threshold{" "}
            <Sym>{"D_c = 0.10\\,\\text{m}"}</Sym> (10 cm, Jibson 2007):</>
          ) : (
            <>İkili sınıf etiketi, kritik deplasman eşiği{" "}
            <Sym>{"D_c = 0.10\\,\\text{m}"}</Sym> (10 cm, Jibson 2007) ile üretilir:</>
          )}
        </p>
        <Eq>
          {String.raw`y = \begin{cases} 1 & D_n \ge 0.10\ \text{m} \\ 0 & D_n < 0.10\ \text{m}\end{cases}`}
        </Eq>
        <p>
          {en ? (
            <>This physical label is the supervised target of the PINN below — so the network learns
            <em> mechanics</em>, not just statistics.</>
          ) : (
            <>Bu fiziksel etiket, aşağıdaki PINN’in denetimli öğrenme hedefidir —
            yani ağ, salt istatistiği değil <em>mekaniği</em> öğrenir.</>
          )}
        </p>
      </Section>

      {/* 6 — PINN */}
      <Section
        step="6"
        title={t("Fizik-Bilgili Sinir Ağı (PINN)", "Physics-Informed Neural Network (PINN)")}
        hint="src/pinn/model.py · LandslidePINN"
      >
        <p>
          {en ? (
            <>A feed-forward network with Swish activations and 37 input features (slope, elevation, aspect,
            lithology one-hot + <Sym>{"c', \\varphi', \\gamma"}</Sym>, <Sym>{"k_y"}</Sym>,{" "}
            <Sym>{"\\log D_n"}</Sym>, PGA):</>
          ) : (
            <>37 öznitelik (eğim, yükseklik, bakı, litoloji one-hot + <Sym>{"c', \\varphi', \\gamma"}</Sym>,{" "}
            <Sym>{"k_y"}</Sym>, <Sym>{"\\log D_n"}</Sym>, PGA) girişli, Swish aktivasyonlu ileri-beslemeli ağ:</>
          )}
        </p>
        <Eq note={t("Katman genişlikleri; çıkış sigmoid ile P(heyelan) ∈ (0,1)", "Layer widths; sigmoid output gives P(landslide) ∈ (0,1)")}>
          {String.raw`37 \rightarrow 256 \rightarrow 128 \rightarrow 64 \rightarrow 32 \rightarrow 1`}
        </Eq>
        <p>
          {en ? (
            <>The loss has three terms: <strong>Focal Loss</strong> for imbalanced classes, a{" "}
            <strong>stability penalty</strong> that punishes landslide predictions on flat, weakly shaken
            ground, and a <strong>physics-path constraint</strong> corresponding to the PINN collocation
            points. Collocation pairs (<Sym>{"x_a \\to x_b"}</Sym>) are generated by increasing PGA or slope
            by a small step; <Sym>{"k_y"}</Sym> and <Sym>{"D_n"}</Sym> are recomputed with Mohr–Coulomb +
            Jibson (2007). The model is penalised if probability drops along this path:</>
          ) : (
            <>Kayıp fonksiyonu üç terimdir: dengesiz sınıflar için <strong>Focal Loss</strong>,
            düz ve zayıf sarsıntılı bölgede heyelan tahminini cezalandıran{" "}
            <strong>stabilite cezası</strong> ve PINN kolokasyon noktalarına karşılık gelen{" "}
            <strong>fizik-yolu kısıtı</strong>. Kolokasyon çiftleri (<Sym>{"x_a \\to x_b"}</Sym>)
            PGA veya eğim küçük bir adım artırılarak üretilir; <Sym>{"k_y"}</Sym> ve{" "}
            <Sym>{"D_n"}</Sym> Mohr–Coulomb + Jibson (2007) ile yeniden hesaplanır.
            Model bu yol boyunca olasılığı düşürürse cezalandırılır:</>
          )}
        </p>
        <Eq note={t(
          "α=0.5, γ=2; λ_s doğrusal artar (1→5); λ_m = 12. Kolokasyon PGA'ları 0.02–1.30 g aralığından örneklenir",
          "α=0.5, γ=2; λ_s ramps linearly (1→5); λ_m = 12. Collocation PGAs are sampled from 0.02–1.30 g",
        )}>
          {en
            ? String.raw`\mathcal{L} = \underbrace{-\alpha\,(1-p_t)^{\gamma}\log p_t}_{\text{Focal}} + \lambda_s\,\mathcal{L}_{\text{stability}} + \lambda_m\,\underbrace{\overline{\operatorname{ReLU}\big(P(x_a)-P(x_b)\big)}}_{\text{PGA}\uparrow,\ \theta\uparrow\ \Rightarrow\ P\not\downarrow}`
            : String.raw`\mathcal{L} = \underbrace{-\alpha\,(1-p_t)^{\gamma}\log p_t}_{\text{Focal}} + \lambda_s\,\mathcal{L}_{\text{stabilite}} + \lambda_m\,\underbrace{\overline{\operatorname{ReLU}\big(P(x_a)-P(x_b)\big)}}_{\text{PGA}\uparrow,\ \theta\uparrow\ \Rightarrow\ P\not\downarrow}`}
        </Eq>
        <p>
          {en ? (
            <>Evaluation uses <strong>spatial block cross-validation</strong> (0.25° blocks; neighbouring
            landslides are never split between training and test). The decision threshold is chosen by
            maximising <Sym>{"F_1"}</Sym> on the validation blocks.</>
          ) : (
            <>Değerlendirme <strong>mekânsal blok çapraz doğrulama</strong> ile yapılır
            (0.25° bloklar; komşu heyelanlar eğitim ve teste bölünmez). Karar eşiği
            doğrulama bloklarında <Sym>{"F_1"}</Sym> maksimize edilerek seçilir.</>
          )}
        </p>
      </Section>

      {/* 7 — Kritik PGA çıkarımı */}
      <Section
        step="7"
        title={t("Kritik PGA Çıkarımı", "Deriving the Critical PGA")}
        hint={t("Uygulamanın çekirdek sorusu", "The core question of the application")}
      >
        <p>
          {en ? (
            <>For a fixed slope, PGA is swept; the value at which the model's landslide probability first
            exceeds the threshold is taken as the <strong>critical PGA (ML)</strong>:</>
          ) : (
            <>Sabit bir şev için PGA taranır; modelin heyelan olasılığının eşiği ilk
            aştığı değer <strong>kritik PGA (ML)</strong> olarak alınır:</>
          )}
        </p>
        <Eq>
          {en
            ? String.raw`\text{PGA}_{crit} = \min\{\,\text{PGA} : P_{\theta}(\text{landslide}\mid \text{PGA}) \ge \tau\,\}`
            : String.raw`\text{PGA}_{krit} = \min\{\,\text{PGA} : P_{\theta}(\text{heyelan}\mid \text{PGA}) \ge \tau\,\}`}
        </Eq>
        <p>
          {en ? (
            <>In parallel, the PGA giving the Newmark <Sym>{"D_n=10\\,\\text{cm}"}</Sym> threshold for the
            same slope is plotted as the physical comparison curve (see the{" "}
            <span className="font-medium">Critical PGA</span> page). The regional result uses τ = 0.5 and
            reports uncertainty from 6 models (final + 5 CV folds). Because the{" "}
            <Sym>{"\\tau = 0.5"}</Sym> threshold depends on the negative sampling ratio, a sampling-independent{" "}
            <strong>onset</strong> definition is also given: likelihood ratio{" "}
            <Sym>{"LR = \\tfrac{P}{1-P}\\cdot\\tfrac{N_{neg}}{N_{pos}} = 1"}</Sym>, the probabilistic
            counterpart of the Frequency Ratio method.</>
          ) : (
            <>Paralelde, aynı şev için Newmark <Sym>{"D_n=10\\,\\text{cm}"}</Sym>{" "}
            eşiğini veren PGA, fiziksel karşılaştırma eğrisi olarak çizilir
            (bkz. <span className="font-medium">Kritik PGA</span> sayfası). Bölgesel
            sonuçta τ = 0.5 kullanılır ve belirsizlik 6 modelden (nihai + 5 CV katı)
            raporlanır. <Sym>{"\\tau = 0.5"}</Sym> eşiği negatif örnekleme oranına
            bağlı olduğundan, örneklemeden bağımsız <strong>başlangıç</strong> tanımı da verilir:
            olabilirlik oranı <Sym>{"LR = \\tfrac{P}{1-P}\\cdot\\tfrac{N_{neg}}{N_{poz}} = 1"}</Sym>,
            yani Frekans Oranı yönteminin olasılıksal karşılığı.</>
          )}
        </p>
      </Section>

      {/* Dürüst kısıtlar */}
      <Card className="border-amber-300/60 bg-amber-50 dark:border-amber-500/30 dark:bg-amber-500/10">
        <CardTitle hint={t("Bilimsel şeffaflık — tez savunmasında açıkça belirtilmelidir", "Scientific transparency — to be stated explicitly in the thesis defence")}>
          {t("Model Kısıtları", "Model Limitations")}
        </CardTitle>
        {en ? (
          <ul className="list-disc space-y-1.5 pl-5 text-sm text-amber-900 dark:text-amber-200">
            <li>
              <strong>Lithology is a proxy</strong> (Macrostrat, CC-BY) — not the official MTA geological
              map. Cohesion/friction values are class averages.
            </li>
            <li>
              <strong>FEM is an idealised 2D section</strong>: the Griffiths &amp; Lane (1999)
              elasto-viscoplastic SSR solver runs on an H = 20 m slope section with the pilot slope and
              lithology; it is not the real pilot topography nor a dynamic time-domain analysis
              (pseudo-static <Sym>{"k_h"}</Sym>).
            </li>
            <li>
              <strong>Critical PGA (τ = 0.5) is sensitive to the sampling design</strong>: with a
              negative/positive ratio of 1 it is ≈ 0.42 g, 1.5 gives ≈ 0.56 g and 2.5 gives ≈ 0.72 g;
              AUC does not change. The value should be reported with its range.
            </li>
            <li>
              Newmark assumes a <strong>rigid block</strong> (no internal deformation) — it is more
              conservative than the ML; that is why the gap between the two curves is meaningful.
            </li>
          </ul>
        ) : (
          <ul className="list-disc space-y-1.5 pl-5 text-sm text-amber-900 dark:text-amber-200">
            <li>
              <strong>Litoloji bir proxy’dir</strong> (Macrostrat, CC-BY) — resmî
              MTA jeoloji haritası değildir. Kohezyon/sürtünme değerleri sınıf-ortalamasıdır.
            </li>
            <li>
              <strong>FEM 2B idealize kesittir</strong>: Griffiths &amp; Lane (1999)
              elasto-viskoplastik SSR çözücüsü pilot eğim/litolojiyle H = 20 m'lik
              bir şev kesitinde çalışır; gerçek pilot topoğrafyası ve dinamik
              zaman-tanım analizi değildir (psödo-statik <Sym>{"k_h"}</Sym>).
            </li>
            <li>
              <strong>Kritik PGA (τ = 0.5) örnekleme tasarımına duyarlıdır</strong>:
              negatif/pozitif oranı 1 iken ≈ 0.42 g, 1.5 iken ≈ 0.56 g, 2.5 iken ≈ 0.72 g
              bulunur; AUC değişmez. Değer aralığıyla birlikte raporlanmalıdır.
            </li>
            <li>
              Newmark <strong>rijit-blok</strong> varsayar (iç deformasyon yok) —
              ML’den daha muhafazakârdır; iki eğrinin farkı bu yüzden anlamlıdır.
            </li>
          </ul>
        )}
      </Card>

      {/* Literatür konumlandırma */}
      <Card>
        <CardTitle hint={t("Bu tezin yayınlanmış güncel çalışmalar içindeki yeri", "Where this thesis sits among recent published work")}>
          {t("Literatürdeki Konum", "Position in the Literature")}
        </CardTitle>
        <div className="space-y-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          {en ? (
            <>
              <p>
                This work shares <em>the same physical basis</em> (Mohr–Coulomb) and{" "}
                <em>the same USGS composite PGA envelope</em> (their max. ≈ 1.27 g; ours 1.31 g) with{" "}
                <strong className="text-slate-700 dark:text-slate-200">
                  Wang et al. (2026, Nature — Communications Earth &amp; Environment)
                </strong>
                , which studies the same 2023 Kahramanmaraş earthquake. Wang et al. estimate slope-strength
                change by <strong>InSAR</strong> surface-deformation inversion, while this thesis focuses on a{" "}
                <strong>PINN + Newmark</strong> hybrid that turns slope strength directly into a
                <strong> critical PGA</strong>. The two approaches complement each other.
              </p>
              <p>
                The conceptual <strong>Digital Twin</strong> framework is consistent with Brocca et al. (2026,
                Frontiers in Science), and the problem statement directly matches the{" "}
                <strong>AFAD-UDAP 2026</strong> priority research themes (earthquake, landslide, digital twin,
                machine learning, susceptibility mapping, PGA).
              </p>
            </>
          ) : (
            <>
              <p>
                Bu çalışma, aynı 2023 Kahramanmaraş depremi için yürütülen{" "}
                <strong className="text-slate-700 dark:text-slate-200">
                  Wang vd. (2026, Nature — Communications Earth &amp; Environment)
                </strong>{" "}
                çalışmasıyla <em>aynı fiziksel temeli</em> (Mohr–Coulomb) ve{" "}
                <em>aynı USGS bileşik PGA zarfını</em> (onların maks. ≈ 1.27 g; bizde 1.31 g)
                paylaşır. Wang vd. şev dayanımı değişimini <strong>InSAR</strong> yüzey
                deformasyonu tersinimi ile kestirir; bu tez ise şev dayanımını doğrudan
                <strong> kritik PGA</strong>'ya çeviren bir <strong>PINN + Newmark</strong>{" "}
                hibridine odaklanır. İki yaklaşım birbirini tamamlar.
              </p>
              <p>
                Kavramsal <strong>Dijital İkiz</strong> çerçevesi Brocca vd. (2026,
                Frontiers in Science) ile uyumludur; problem tanımı ise{" "}
                <strong>AFAD-UDAP 2026</strong> öncelikli araştırma temalarıyla (deprem,
                heyelan, dijital ikiz, makine öğrenmesi, duyarlılık haritalama, PGA)
                doğrudan örtüşür.
              </p>
            </>
          )}
        </div>
      </Card>

      {/* Referanslar */}
      <Card>
        <CardTitle>{t("Temel Referanslar", "Key References")}</CardTitle>
        <ul className="space-y-1.5 text-sm text-slate-600 dark:text-slate-300">
          <li>
            Wang, Y., Dahal, A., van Westen, C.J., Görüm, T. &amp; Tanyaş, H.
            (2026). <em>New and existing settlements built on hillslopes weakened
            by the 2023 Kahramanmaraş earthquake sequence.</em> Communications
            Earth &amp; Environment 7:521.
          </li>
          <li>
            Brocca, L. <em>et al.</em> (2026). <em>A Digital Twin of the
            terrestrial water cycle.</em> Frontiers in Science.
          </li>
          <li>
            Jibson, R.W. (2007). <em>Regression models for estimating
            coseismic landslide displacement.</em> Engineering Geology 91(2–4).
          </li>
          <li>
            Ambraseys, N.N. &amp; Menu, J.M. (1988). <em>Earthquake-induced
            ground displacements.</em> Earthquake Eng. Struct. Dyn. 16(7).
          </li>
          <li>
            Newmark, N.M. (1965). <em>Effects of earthquakes on dams and
            embankments.</em> Géotechnique 15(2).
          </li>
          <li>
            Raissi, Perdikaris &amp; Karniadakis (2019).{" "}
            <em>Physics-informed neural networks.</em> J. Comput. Phys. 378.
          </li>
          <li className="text-xs text-slate-400 dark:text-slate-500">
            {t(
              "AFAD-UDAP 2026 Çağrı Metni — Ulusal Deprem Araştırma Programı (öncelikli temalar: deprem, heyelan, dijital ikiz, makine öğrenmesi, PGA).",
              "AFAD-UDAP 2026 Call Text — National Earthquake Research Programme (priority themes: earthquake, landslide, digital twin, machine learning, PGA).",
            )}
          </li>
        </ul>
      </Card>
    </div>
  );
}
