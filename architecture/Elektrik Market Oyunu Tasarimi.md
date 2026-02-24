# Elektrik Piyasası Simülasyon Oyunu — Detaylı Tasarım Dokümanı

## Genel Bakış

Bu doküman, gerçek elektrik piyasalarını yüksek sadakatle simüle eden, akademik temelli ancak eğlenceli bir çok oyunculu elektrik piyasası oyununun kapsamlı tasarımını sunmaktadır. Oyun; day-ahead piyasası, intraday piyasası, yan hizmet (ancillary services) piyasaları, fiziksel şebeke kısıtları ile güç akışı (power flow), ve optimizasyon araçlarını tek bir platformda birleştirir. Stanford Üniversitesi'nin Energy Market Game (EMG) projesi — genco, retailer, VIU ve trader rolleri ile nodal fiyatlama, FTR'ler, çevresel politikalar ve çok düğümlü şebekeleri içeren kapsamlı bir simülasyon — bu tasarım için temel referans noktasıdır. ASSUME Framework ise agent-based simülasyonlar ve reinforcement learning entegrasyonu ile Avrupa piyasa yapılarını modelleyen açık kaynaklı bir araç kutusu olarak ek bir ilham kaynağı oluşturmaktadır.[^1][^2][^3][^4]

***

## Mimari ve Teknoloji Yığını

### Backend

- **Framework:** Python Flask (veya FastAPI)
- **Veritabanı:** SQLite (lokal geliştirme) — SQLAlchemy ORM ile
- **Güç Akışı Motoru:** pandapower (Newton-Raphson AC power flow, DC power flow, Optimal Power Flow)[^5][^6]
- **Optimizasyon Motoru:** Pyomo (LP, MILP, NLP çözücülerle entegre — CBC, GLPK, Gurobi)[^7][^8]
- **Gerçek Zamanlı İletişim:** WebSocket (Flask-SocketIO)

### Frontend

- **Web Arayüzü:** React veya Vue.js (SPA)
- **Şebeke Görselleştirme:** D3.js veya Plotly ile interaktif grid haritası
- **Grafikler:** Plotly / Chart.js (merit order, fiyat grafikleri, yük eğrileri)

### Veritabanı Şeması (SQLite)

Ana tablolar:

| Tablo | Açıklama |
|-------|----------|
| `users` | Kullanıcı bilgileri, hash'lenmiş şifreler, roller |
| `games` | Oyun oturumları, parametreleri, durumu |
| `players` | Oyuncuların oyun içi rolleri, nakit bakiyesi |
| `buses` | Şebekedeki düğümler (bara), voltaj seviyeleri |
| `lines` | İletim hatları (kapasite, empedans, uzunluk) |
| `transformers` | Trafo parametreleri |
| `generators` | Üretim birimleri (tip, kapasite, maliyet, emisyon) |
| `loads` | Yük profilleri (her bara için) |
| `bids` | Day-ahead, intraday, ancillary teklifleri |
| `market_results` | Piyasa takas sonuçları, nodal fiyatlar |
| `contracts` | Forward, FTR, PPA, kapasite sözleşmeleri |
| `powerflow_results` | Güç akışı sonuçları (hat yükleri, voltajlar) |
| `ancillary_results` | Yan hizmet takas sonuçları |
| `carbon_market` | Emisyon izinleri, karbon fiyatları |

***

## Kullanıcı Yönetimi ve Roller

### Kimlik Doğrulama

Kullanıcı giriş sistemi Flask-Login ve SQLAlchemy ile inşa edilir. Şifreler `werkzeug.security` ile hash'lenir (bcrypt veya PBKDF2). Session tabanlı kimlik doğrulama uygulanır.[^9]

### Rol Tabanlı Erişim

| Rol | Yetkiler |
|-----|----------|
| **System Admin** | Oyun oluşturma/silme, şebeke topolojisi düzenleme, kullanıcı yönetimi, piyasa parametreleri ayarlama, güç akışı koşturma |
| **Game Master (GM)** | Oyun yönetimi, turları ilerletme, piyasa kurallarını açma/kapama, oyuncu bakiyelerini düzenleme[^4] |
| **GenCo (Üretici)** | Santral portföyü yönetimi, teklifler verme, yatırım/devre dışı bırakma, sözleşme yapma |
| **Retailer (Perakendeci)** | Tüketici talebi yönetme, toptan alım, perakende fiyat belirleme |
| **Trader** | Finansal enstrüman ticareti (FTR, karbon, REC), türev sözleşmeler |
| **TSO (Sistem Operatörü)** | AI veya insan tarafından oynanabilir; şebeke güvenliği, yan hizmet tedariki, redispatch |
| **Viewer/Observer** | Salt okunur erişim; piyasa sonuçlarını ve şebeke durumunu izleme |

***

## Fiziksel Şebeke ve Coğrafi Yapı

### Şebeke Topolojisi

Oyun, pandapower üzerine inşa edilen gerçekçi bir güç sistemi ağı içerir. pandapower, eleman tabanlı ağ modelleme ile bara (bus), hat (line), trafo (transformer), yük (load), jeneratör (gen/sgen), harici şebeke bağlantısı (ext_grid) ve batarya gibi tüm temel bileşenleri destekler.[^6][^10]

### Coğrafi Bölgeler (Zone)

Örnek bir kurulum olarak Avrupa elektrik piyasası referansıyla 4-8 bölge tanımlanabilir:

- **Bölge Kuzey:** Rüzgar ağırlıklı üretim, yüksek kapasite
- **Bölge Güney:** Güneş ve doğalgaz ağırlıklı
- **Bölge Merkez:** Endüstriyel yük merkezi, nükleer + kömür
- **Bölge Doğu:** Hidroelektrik ve pompalı depolama

Her bölge bir veya birden fazla bara (node) içerir. Bölgeler arası iletim hatları kapasite kısıtlarına (MW limitleri) sahiptir, bu da kongestion (tıkanıklık) ve zonal/nodal fiyat farklılıkları yaratır.[^11][^12]

### pandapower Ağ Elemanları

```python
import pandapower as pp

net = pp.create_empty_network()

# Baralar
b1 = pp.create_bus(net, vn_kv=380., name="Kuzey_380kV", zone="Kuzey")
b2 = pp.create_bus(net, vn_kv=380., name="Guney_380kV", zone="Güney")
b3 = pp.create_bus(net, vn_kv=380., name="Merkez_380kV", zone="Merkez")

# İletim hatları (kapasite kısıtlı)
pp.create_line_from_parameters(net, from_bus=b1, to_bus=b3,
    length_km=200, r_ohm_per_km=0.06, x_ohm_per_km=0.3,
    c_nf_per_km=11, max_i_ka=1.5, name="Kuzey-Merkez")

# Trafolar
pp.create_transformer(net, hv_bus=b3, lv_bus=b3_lv,
    std_type="100 MVA 220/110 kV", name="Merkez_Trafo")

# Jeneratörler (oyuncuların santralleri)
pp.create_gen(net, bus=b1, p_mw=500, vm_pu=1.02,
    name="Ruzgar_Ciftligi_1", type="WP")

# Yükler
pp.create_load(net, bus=b3, p_mw=800, q_mvar=200,
    name="Endustriyel_Yuk")
```

### Güç Akışı (Power Flow) Motoru

Her piyasa turunda, market clearing'den sonra pandapower AC veya DC güç akışı koşturulur:[^5]

- **AC Power Flow (Newton-Raphson):** Hat kayıpları, reaktif güç akışı, voltaj profilleri
- **DC Power Flow:** Hızlı yaklaşım, kongestion analizi için
- **Optimal Power Flow (OPF):** Maliyet minimizasyonu ile jeneratör dispatch'i, kısıtlar altında

Güç akışı sonuçları oyunculara geri bildirim olarak sunulur:

- Hat yükleme oranları (% loading) — kırmızı/sarı/yeşil renkle gösterilir
- Voltaj profilleri (pu)
- Kayıplar (MW)
- Kongestion durumu (hangi hatlarda tıkanıklık var)

***

## Piyasa Yapıları ve Ticaret Mekanizmaları

### Day-Ahead Piyasası (Gün Öncesi)

Day-ahead piyasası, oyunun ana ticaret mekanizmasıdır. Stanford EMG'deki gibi, her periyot (saat) için jeneratörler kapasite-fiyat çiftleri olarak teklif verir ve sistem operatörü merit order'a göre piyasayı takas eder.[^4][^1]

**Teklif Yapısı:**
- GenCo'lar her jeneratör birimi için (P_teklif MW, Fiyat €/MWh) çiftleri sunar
- Çoklu dilimli teklifler (multi-block bids) desteklenir (örneğin: 0-100 MW @ 25 €/MWh, 100-200 MW @ 35 €/MWh)
- Minimum çalışma süresi ve startup maliyetleri dikkate alınır

**Takas Mekanizması (Market Clearing):**
Merit order dispatch — teklifler artan fiyat sırasına dizilir, talep karşılanana kadar birimler devreye alınır. Son devreye giren birimin fiyatı, piyasa takas fiyatını belirler (uniform pricing).[^13][^4]

**Nodal Fiyatlama:**
Şebeke kısıtları mevcut olduğunda, LMP (Locational Marginal Pricing) hesaplanır. Her bara (node) için fiyat; enerji maliyeti + kongestion maliyeti + kayıp maliyetinden oluşur:[^14][^15]

\[
LMP_i = \lambda_{enerji} + \lambda_{kongestion,i} + \lambda_{kayip,i}
\]

### Intraday Piyasası (Gün İçi)

Day-ahead'den sonra açılan sürekli ticaret platformu:

- Continuous matching (sürekli eşleşme) ile çalışır
- Gate closure: teslimattan 5-60 dakika önce[^7]
- Rüzgar/güneş tahmin güncellemeleri nedeniyle pozisyon düzeltme imkanı
- Pay-as-bid fiyatlama

### Yan Hizmet (Ancillary Services) Piyasaları

Avrupa piyasa tasarımına uygun olarak üç ana dengeleme ürünü modellenir:[^16][^17]

| Ürün | Aktivasyon | Süre | Açıklama |
|------|-----------|------|----------|
| **FCR** (Frequency Containment Reserve) | Otomatik, saniyeler | Sürekli | Frekans sapmasına ilk tepki, 50 Hz'e yakın tutma[^16] |
| **aFRR** (automatic Frequency Restoration Reserve) | Otomatik, <30s | 5-15 dk | Otomatik frekans restorasyonu, PICASSO platformu[^18] |
| **mFRR** (manual Frequency Restoration Reserve) | Manuel, <15 dk | 15+ dk | Manuel aktivasyon, MARI platformu[^19][^18] |

**Tedarik Mekanizması:**
- Kapasite piyasası (D-1): TSO, gerekli rezerv hacmini 4 saatlik bloklar halinde ihale eder
- Enerji piyasası: Aktivasyon durumunda ödeme (pay-as-bid veya merit order)
- Oyuncular hem kapasite hem enerji teklifleri sunar
- Kapasite ayrılan birimler aynı anda toptan piyasada satılamaz[^16]

### Kongestion Yönetimi ve Redispatch

İletim hatlarında tıkanıklık oluştuğunda:

- Zonal pricing modeli: Bölgeler arası fiyat farkları oluşur[^12]
- Redispatch: TSO, düşük fiyatlı bölgede üretimi artırır, yüksek fiyatlı bölgede azaltır[^20][^12]
- Maliyet bazlı veya piyasa bazlı redispatch seçeneği
- pandapower OPF ile otomatik redispatch hesaplanabilir[^6]

***

## Varlıklar (Assets) ve Üretim Portföyü

### Santral Tipleri

| Santral Tipi | Kapasite (MW) | Marjinal Maliyet (€/MWh) | Startup Maliyeti (€) | CO₂ (ton/MWh) | Rampa Hızı (MW/dk) |
|-------------|---------------|--------------------------|----------------------|----------------|---------------------|
| Nükleer | 500-1600 | 8-12 | 500,000 | 0 | 5 |
| Kömür | 200-800 | 30-45 | 50,000 | 0.9 | 10 |
| Doğalgaz (CCGT) | 100-600 | 40-65 | 15,000 | 0.37 | 30 |
| Doğalgaz (OCGT) | 50-200 | 70-100 | 5,000 | 0.55 | 50 |
| Rüzgar | 50-400 | 0 | 0 | 0 | N/A |
| Güneş (PV) | 20-300 | 0 | 0 | 0 | N/A |
| Hidroelektrik | 100-1000 | 3-8 | 0 | 0 | 100 |
| Pompalı Depo | 100-500 | Piyasa | 0 | 0 | 80 |
| Batarya (BESS) | 10-200 | Piyasa | 0 | 0 | Anlık |

Santral parametreleri Stanford EMG'deki gibi yapılandırılabilir: farklı sabit/değişken maliyetler, farklı kapasiteler, bakım süreleri ve emisyon oranları.[^4]

### Yenilenebilir Enerji Kaynakları

Rüzgar ve güneş üretimi stokastik olarak modellenir:

- Saatlik kapasite faktörleri (normal dağılım veya gerçek profiller)
- Aynı bölge ve tipteki tüm birimler korelasyonlu[^4]
- Must-run modu desteklenir (negatif fiyat olasılığı)
- Her MWh yenilenebilir üretim bir REC (Renewable Energy Certificate) üretir

### Enerji Depolama

Batarya (BESS) ve pompalı depolama birimleri FlexPower modelindeki gibi üç piyasada optimize edilebilir:[^7]

- Charge/discharge kararları
- State of Charge (SOC) takibi
- Round-trip efficiency (örn. %85-90)
- Degradation modeli (isteğe bağlı)
- Pyomo ile optimal şarj-deşarj programı

### Yatırım ve Devre Dışı Bırakma

Oyuncular tur bazında yeni santral inşa edebilir veya mevcut santralleri devre dışı bırakabilir:

- İnşaat süresi (turn sayısı olarak): nükleer 5 tur, rüzgar 2 tur, gaz 3 tur
- CAPEX ve finansman maliyeti
- Emeklilik/söküm maliyeti
- Kapasite piyasası geliri ile yatırım teşviki

***

## Finansal Enstrümanlar ve Türev Piyasaları

Stanford EMG'nin kapsamlı finansal araçları referans alınarak aşağıdaki enstrümanlar tasarlanır:[^4]

### Sözleşme Tipleri

| Enstrüman | Açıklama | Hedge Amacı |
|-----------|----------|-------------|
| **Forward Swap** | Sabit fiyat üzerinden enerji alım-satım sözleşmesi | Fiyat riski hedge'i |
| **FTR (Financial Transmission Right)** | İki düğüm arası kongestion farkını ödeyen sözleşme | Kongestion riski hedge'i |
| **PPA (Power Purchase Agreement)** | Belirli bir yenilenebilir birimden uzun vadeli alım | Uzun vadeli fiyat güvencesi |
| **Kapasite Sözleşmesi** | TSO'ya belirli kapasite sağlama taahhüdü | Kaynak yeterliliği |
| **Cap/Floor Kontratlar** | Fiyat üst/alt sınırı koruması | Volatilite koruması |
| **Karbon İzni** | Emisyon hakkı (cap-and-trade sisteminde) | Çevresel uyum |
| **REC** | Yenilenebilir enerji sertifikası | RPS uyumu |

### OTC ve Borsa İşlemleri

- Oyuncular arası doğrudan (OTC) teklif/kabul mekanizması
- Standart ürünler için borsa bazlı açık artırma (uniform-price auction)
- Short selling izni (oyun ayarına bağlı, oyun sonunda ceza)[^4]

***

## Çevresel Politikalar

### Karbon Vergisi

Sabit vergi oranı (€/ton CO₂) — GenCo'ların marjinal maliyetine doğrudan eklenir. Bu durum merit order kaymasına neden olabilir: yüksek emisyonlu kömür santralleri pahalılaşırken, gaz santralleri göreceli olarak ucuzlar.[^4]

### Cap-and-Trade Sistemi

- Toplam emisyon tavanı belirlenir
- Karbon izinleri başlangıçta ihale veya tahsis yoluyla dağıtılır
- İzinler oyuncular arasında serbestçe alınıp satılabilir
- Oyun sonunda eksik izin başına ceza uygulanır[^4]

### Yenilenebilir Portföy Standardı (RPS)

- Perakendeciler toplam satışlarının belirli bir yüzdesini yenilenebilir kaynaklardan karşılamak zorundadır
- REC ticareti ile uyum sağlanır
- Eksik REC başına ceza[^4]

***

## Optimizasyon Araçları (Pyomo Entegrasyonu)

### Oyuncu Tarafı Optimizasyon

Oyuncuların kullanabileceği entegre Pyomo araçları:

**1. Teklif Optimizasyonu:**
```python
import pyomo.environ as pyo

model = pyo.ConcreteModel()
model.T = pyo.RangeSet(1, 24)  # 24 saat
model.p = pyo.Var(model.T, within=pyo.NonNegativeReals, bounds=(0, P_max))

# Karı maksimize et
model.profit = pyo.Objective(
    expr=sum(price_forecast[t] * model.p[t] - marginal_cost * model.p[t]
             for t in model.T),
    sense=pyo.maximize
)

# Rampa kısıtı
def ramp_rule(model, t):
    if t == 1: return pyo.Constraint.Skip
    return -ramp_rate <= model.p[t] - model.p[t-1] <= ramp_rate
model.ramp = pyo.Constraint(model.T, rule=ramp_rule)
```


**2. BESS Optimizasyonu:**
FlexPower modeline benzer şekilde, batarya şarj-deşarj programı Pyomo MILP olarak formüle edilir:[^21][^7]

\[
\max \sum_{t=1}^{T} \pi_t \cdot (d_t - c_t) \cdot \Delta t
\]

SOC kısıtı, kapasite limitleri ve round-trip efficiency ile birlikte çözülür.

**3. Portföy Optimizasyonu:**
Çoklu santral ve piyasa katılımı için birleşik optimizasyon — aynı anda day-ahead, intraday ve ancillary services gelir maksimizasyonu.

### Sistem Tarafı Optimizasyon (Admin/TSO)

- **Security-Constrained Economic Dispatch (SCED):** Şebeke kısıtları altında en düşük maliyetli dispatch
- **Unit Commitment (MILP):** Startup/shutdown kararları, minimum çalışma süreleri
- **OPF:** pandapower'ın yerleşik OPF fonksiyonları ile maliyet minimizasyonu[^6]
- **Redispatch Optimizasyonu:** Kongestion yönetimi için yeniden dispatch

***

## Oyun Mekaniği ve Tur Yapısı

### Zaman Modeli

Her oyun turu bir "gün"ü temsil eder. Her gün içinde:

1. **Planlama Fazı** — Oyuncular portföylerini inceler, tahminleri görür
2. **Yan Hizmet İhalesi (D-1)** — FCR, aFRR, mFRR kapasitesi ihale edilir
3. **Day-Ahead Piyasası (D-1, 12:00)** — 24 saatlik teklifler verilir, piyasa takas edilir
4. **Intraday Piyasası (D-1 15:00 — D)** — Sürekli ticaret, pozisyon düzeltme
5. **Gerçek Zamanlı Operasyon** — Güç akışı koşturulur, dengeleme aktivasyonları
6. **Uzlaştırma (Settlement)** — Tüm piyasa sonuçları finansal olarak uzlaştırılır
7. **Yatırım Kararları** — Yeni santral inşaatı veya devre dışı bırakma (her N turda bir)

### Stokastik Olaylar

Oyuna gerçekçilik ve heyecan katan rastgele olaylar:

- Santral arızaları (forced outage) — büyük bir birimin beklenmedik çıkışı
- Rüzgar/güneş tahmin hataları — gün içi piyasada düzeltme gerektirir
- Talep şokları — ani sıcak/soğuk hava dalgası
- Yakıt fiyat dalgalanmaları — doğalgaz/kömür spot fiyat değişimleri
- İletim hattı arızaları — N-1 kontenjansı
- Politik olaylar — karbon vergisi artışı, yeni düzenleme

### Skorlama ve Sıralama

TU Delft elektrik piyasası oyunundaki gibi, temel skor metriği şirket değeridir:[^22]

\[
\text{Skor} = \text{Nakit Bakiyesi} + \text{Varlık Değeri} - \text{Borçlar} - \text{Cezalar}
\]

Ek metrikler:
- Toplam kâr/zarar
- Piyasa payı
- Karbon ayak izi (düşük = bonus puan)
- Sistem güvenilirliğine katkı (ancillary services)
- Yatırım getirisi (ROI)

***

## Pandapower — Pyomo Entegrasyon Mimarisi

### Veri Akışı

```
Oyuncu Teklifleri → Merit Order Sorting → Market Clearing (Pyomo LP)
                                              ↓
                                    Dispatch Sonuçları
                                              ↓
                               pandapower Network Güncelleme
                               (gen.p_mw, load.p_mw ayarlama)
                                              ↓
                                    pp.runpp(net) → AC Power Flow
                                              ↓
                              Fizibilite Kontrolü (hat limitleri)
                                     ↙              ↘
                              Feasible           Infeasible
                                 ↓                    ↓
                           Sonuç Kayıt          Redispatch / OPF
                                                      ↓
                                              Yeni Dispatch + Maliyet
```

### Market Clearing Pyomo Modeli

```python
def market_clearing(bids, demand, net):
    model = pyo.ConcreteModel()
    model.G = pyo.Set(initialize=range(len(bids)))
    model.p = pyo.Var(model.G, within=pyo.NonNegativeReals)
    
    # Her jeneratörün kapasitesine göre üst limit
    def capacity_rule(model, g):
        return model.p[g] <= bids[g]['capacity']
    model.cap = pyo.Constraint(model.G, rule=capacity_rule)
    
    # Arz-talep dengesi
    model.balance = pyo.Constraint(
        expr=sum(model.p[g] for g in model.G) >= demand
    )
    
    # Toplam maliyeti minimize et
    model.cost = pyo.Objective(
        expr=sum(bids[g]['price'] * model.p[g] for g in model.G),
        sense=pyo.minimize
    )
    
    solver = pyo.SolverFactory('cbc')
    solver.solve(model)
    return model
```

### pandapower Güç Akışı Entegrasyonu

Market clearing sonrası jeneratör dispatch değerleri pandapower ağına aktarılır ve güç akışı koşturulur:

```python
# Dispatch sonuçlarını pandapower ağına aktar
for g_idx, dispatch_mw in dispatch_results.items():
    net.gen.at[g_idx, 'p_mw'] = dispatch_mw
    net.gen.at[g_idx, 'in_service'] = dispatch_mw > 0

# AC güç akışı koştur
pp.runpp(net, algorithm='nr', calculate_voltage_angles=True)

# Sonuçları kontrol et
line_loading = net.res_line.loading_percent
overloaded = net.res_line[net.res_line.loading_percent > 100]
bus_voltages = net.res_bus.vm_pu
```

Hat limiti aşılırsa, OPF veya redispatch mekanizması devreye girer.[^6]

***

## Detaylı Özellik Listesi

### Piyasa Özellikleri

- Uniform-price auction ve pay-as-bid auction seçenekleri[^4]
- Zonal pricing ve nodal pricing (LMP) modları[^15][^14]
- Negatif fiyat desteği (aşırı yenilenebilir üretim durumunda)[^4]
- Block bid ve linked bid yapıları
- Minimum income condition (MIC) ve curtailable bids

### Şebeke Özellikleri

- N-1 güvenlik kriterleri
- Kirchhoff yasaları ile döngü akışı (loop flow) modelleme[^4]
- Trafo kademesi ayarı (tap changer)
- Reaktif güç yönetimi ve voltaj kontrolü
- HVDC hatları (pandapower dcline desteği)[^23]

### Analitik ve Görselleştirme

- Merit order eğrisi (dinamik, demand slider ile)[^13]
- Nodal fiyat haritası (ısı haritası)
- Hat yükleme görselleştirmesi (renk kodlu)
- Fiyat zaman serisi grafikleri
- Oyuncu portföy dashboard'u
- Karbon emisyon takibi
- Piyasa gücü endeksleri (HHI, RSI)

### Eğitim Modülleri

- **Başlangıç:** Basit tek düğüm, 3 jeneratör, merit order öğrenme
- **Orta:** Çok düğümlü ağ, kongestion, FTR'ler
- **İleri:** Tam piyasa (DA + ID + Ancillary), karbon politikaları, OPF
- **Uzman:** Stokastik senaryolar, game theory stratejileri, RL tabanlı AI rakipler

ASSUME framework'teki gibi reinforcement learning (RL) ajanları rakip olarak kullanılabilir — oyuncular gerçek piyasa stratejileri geliştirirken AI rakiplerle rekabet edebilir.[^2][^3]

***

## Örnek Oyun Senaryosu

### "Enerji Dönüşümü Senaryosu"

**Başlangıç durumu:**
- 4 bölge, 8 bara, 12 iletim hattı
- 6 oyuncu (3 GenCo, 2 Retailer, 1 Trader)
- Toplam kurulu güç: 10,000 MW (kömür %40, gaz %25, nükleer %15, rüzgar %10, güneş %5, hidro %5)
- Karbon vergisi: 25 €/ton, her 5 turda artış
- RPS hedefi: %30, her 10 turda artış
- 30 tur (30 gün simülasyonu)

**Oyun akışı:**
1. İlk 10 tur: Mevcut portföyle işletme öğrenimi, piyasa dinamiklerini kavrama
2. 10-20 tur: Karbon vergisi artışı merit order'ı değiştirir, yatırım kararları kritik hale gelir
3. 20-30 tur: Yenilenebilir penetrasyon artar, depolama önem kazanır, negatif fiyatlar görülür, ancillary services geliri kritik olur

***

## Uygulama Yol Haritası

### Faz 1 — MVP (4-6 hafta)

- Kullanıcı yönetimi (Flask-Login, SQLite)
- Basit tek düğüm day-ahead piyasası
- 3-5 santral tipi, merit order clearing
- Temel UI (teklif verme, sonuç görme)

### Faz 2 — Şebeke Entegrasyonu (4-6 hafta)

- pandapower ile çok düğümlü şebeke
- AC/DC güç akışı entegrasyonu
- Kongestion yönetimi ve nodal fiyatlama
- Hat yükleme görselleştirmesi

### Faz 3 — Gelişmiş Piyasalar (6-8 hafta)

- Intraday piyasası
- Ancillary services (FCR, aFRR, mFRR)
- Finansal enstrümanlar (FTR, forward, PPA)
- Karbon piyasası ve çevresel politikalar

### Faz 4 — Optimizasyon ve AI (4-6 hafta)

- Pyomo tabanlı oyuncu optimizasyon araçları
- BESS optimizasyonu
- AI rakipler (rule-based + RL)
- İleri senaryolar ve stokastik olaylar

### Faz 5 — Polish ve Dağıtım (2-4 hafta)

- Kapsamlı eğitim modülleri
- Performans optimizasyonu
- Docker ile dağıtım
- Dokümantasyon ve API referansı

---

## References

1. [Energy Market Game | FSI - PESD (Stanford)](https://pesd.fsi.stanford.edu/research/energy-market-game) - A web-based game that allows players to take on the roles of electricity generating companies (“genc...

2. [ASSUME: Agent-Based Electricity Markets Simulation Toolbox ...](https://assume.readthedocs.io) - ASSUME is an open-source toolbox for agent-based simulations of European electricity markets, with a...

3. [ASSUME - Agent-based Simulation for Studying and ...](https://github.com/assume-framework/assume) - ASSUME is an open-source toolbox for agent-based simulations of European electricity markets, with a...

4. [Features of the Energy Market Game](https://www.energymarketgame.org/pdf/features-of-the-energy-market-game.pdf) - by TL Davis · 2024 · Cited by 3 — The Energy Market Game simulates wholesale electricity markets and...

5. [Power Flow — pandapower 2.0.1 documentation - Read the Docs](https://pandapower.readthedocs.io/en/v2.0.1/powerflow/ac.html) - Runs a power flow algorithm (str, “nr”) - algorithm that is used to solve the power flow problem. Th...

6. [About pandapower](https://www.pandapower.org/about/) - pandapower is an element based network calculation tool that supports a wide variety of electric com...

7. [FlexPwr/bess-optimizer](https://github.com/FlexPwr/bess-optimizer) - Implementation of the FlexPower Three Market BESS Optimization Model in Python using pyomo. This rep...

8. [Optimizing with Pyomo: A Complete Step-by-Step Guide](https://www.datacamp.com/tutorial/pyomo) - Learn how to model and solve optimization problems using Pyomo, a powerful Python library. Explore p...

9. [Add Authentication to Flask Apps with Flask-Login | DigitalOcean](https://www.digitalocean.com/community/tutorials/how-to-add-authentication-to-your-app-with-flask-login) - Learn how to add secure authentication to your Flask app using Flask-Login. Implement user sessions,...

10. [pandapower - an Open Source Framework for Automated ...](https://regridintegrationindia.org/wp-content/uploads/sites/3/2017/09/9A_3_GIZ17_084_paper_Thurner.pdf) - by L Thurner · Cited by 3 — The example network depicted in Figure 1 consists of three buses, a line...

11. [[PDF] Studying Optimal Strategies of Transmission Congestion ...](https://www.pjoes.com/pdf-173993-110386?filename=Studying-Optimal-Strategi.pdf) - Therefore, this paper studies the optimization strategy of transmission congestion management in the...

12. [[PDF] Congestion Management Games in Electricity Markets - ZEW](https://www.zew.de/fileadmin/FTP/dp/dp25044.pdf) - This paper proposes a game-theoretic model to analyze the strategic behavior of inc- dec gaming in m...

13. [Merit Order and Marginal Abatement Cost Curve in Python](https://towardsdatascience.com/merit-order-and-marginal-abatement-cost-curve-in-python/) - In a merit order curve, the power plant are ordered in ascending order of marginal costs of electric...

14. [Advanced Nodal Pricing Strategies for Modern Power Distribution ...](https://www.techscience.com/energy/v122n6/61351/html) - This research introduces a novel enhanced nodal pricing mechanism for distribution networks, integra...

15. [Implementing nodal pricing – RAP Blueprint](https://blueprint.raponline.org/deep-dive/implementing-nodal-pricing/) - Locational marginal pricing (LMP), called nodal pricing in its simplest form, entails formation of w...

16. [The European power market: FCR, aFRR, mFRR & wholesale](https://www.enspired-trading.com/blog/the-european-power-market) - Therefore, we have different reserve products with different services and activation times in the sh...

17. [you need to know about Europe's real-time balancing power markets](https://www.time2market.net/blog/all-you-need-to-know-about-europes-real-time-balancing-power-markets) - In the EU, balancing products (Reserves) have different names in each national market, but are inter...

18. [European Ancillary Services Markets: Critical role of FCR and other ...](https://reglobal.org/european-ancillary-services-markets-critical-role-of-fcr-and-other-cross-border-balancing-platforms/) - As already mentioned, IN helps avoid the simultaneous activation of balancing reserves (aFRR) in opp...

19. [mFRR - Elia](https://www.elia.be/en/electricity-market-and-system/system-services/keeping-the-balance/mfrr) - Product design. The flexibility used for manual frequency restoration must comply with the mFRR desi...

20. [[PDF] Congestion Management in European Power Networks: Criteria to ...](https://climatepolicyinitiative.org/wp-content/uploads/2011/12/Congestion-Management-Paper.pdf) - Transmission System Operators (TSOs) are required to intervene in the market to resolve transmission...

21. [Pyomo Mini-Project: Receding Horizon Stochastic Control](https://ndcbe.github.io/optimization/notebooks/assignments/Pyomo-Mini-Project.html) - Two best practices are to (1) write pseudocode and (2) write the optimization model on paper and per...

22. [Electricity Market Game](https://ocw.tudelft.nl/wp-content/uploads/1_Electricity_Market_Game.pdf) - Players have power plants, know current energy prices. • Bid their capacity into a power exchange. •...

23. [pandapower - an Open Source Python Tool for Convenient ...](https://arxiv.org/pdf/1709.06743.pdf) - by L Thurner · 2017 · Cited by 1476 — pandapower supports bus, line and transformer measure- ments. ...

