"""Sovereignty on 1 January 1840 outside the Europe box (docs/11 § 9.1, W5–W7).

Rules by modern country, admin-1 name and coordinates; `NATIVE` marks native lands, which stage1 gives to the
pseudo-state of the province's region (natives.csv). Units that crossed an 1840 border are cut by coarse
polygons (CUTS). Approximations are listed in APPROXIMATIONS.md.
"""
from shapely.geometry import Polygon, box

N = 'NATIVE'

# --- units cut by coarse historical polygons (lon, lat): [(polygon, owner)], the rest keeps the unit's owner ---
CUTS = {
    # Oudh (Awadh) in the middle of Uttar Pradesh; the Doab and Rohilkhand are the Company's
    ('IND', 'Uttar Pradesh'): [(Polygon([(79.4, 28.6), (82.2, 28.2), (84.0, 26.9), (83.4, 25.6), (80.9, 25.5), (79.6, 26.3)]), 'OUD')],
    # Holkar (Indore) in western Madhya Pradesh; Scindia (Gwalior) the north; the Company the east (Saugor, Nerbudda)
    ('IND', 'Madhya Pradesh'): [(box(74.0, 21.0, 77.0, 24.9), 'IDR'), (box(77.0, 24.0, 79.5, 27.0), 'GWA')],
    # Nizam's Hyderabad reached into Marathwada (Maharashtra) and northern Karnataka
    ('IND', 'Maharashtra'): [(box(74.5, 17.5, 78.5, 20.6), 'HYD')],
    ('IND', 'Karnataka'): [(box(75.5, 15.3, 78.0, 18.5), 'HYD')],
    # the Company's Malabar in northern Kerala; Travancore and Cochin to the south
    ('IND', 'Kerala'): [(box(74.5, 10.6, 76.5, 12.9), 'EIC')],
    # Australia: the settled coasts of 1840; the interior is native land
    ('AUS', 'New South Wales'): [(Polygon([(147.0, -37.6), (150.5, -37.6), (153.8, -28.0), (150.0, -28.0), (146.0, -33.0), (144.5, -36.2)]), 'GBR')],
    ('AUS', 'Victoria'): [(Polygon([(140.9, -39.5), (150.2, -39.5), (150.2, -36.5), (145.0, -35.9), (140.9, -36.5)]), 'GBR')],
    ('AUS', 'South Australia'): [(box(136.5, -38.1, 141.0, -33.5), 'GBR')],
    ('AUS', 'Western Australia'): [(box(114.5, -35.2, 118.5, -30.5), 'GBR')],
    ('AUS', 'Tasmania'): [(box(143.0, -44.5, 149.5, -39.0), 'GBR')],  # Van Diemen's Land, British since 1803
    # Algeria: the Saharan south is Tuareg country
    # Russian Turkestan: the Kazakh hordes under Russia in the north, Kokand on the Syr Darya
    # the Qing Far East (Amur and Ussuri, ceded in 1858–60)
}

def _by_name(table, name, default):
    for owner, names in table.items():
        if name in names:
            return owner
    return default

USA = {
    'TEX': ['Texas'],
    'MEX': ['California', 'Nevada', 'Utah', 'Arizona', 'New Mexico'],
    'COM': ['Kansas', 'Colorado'],
    'LAK': ['Nebraska', 'South Dakota', 'North Dakota', 'Wyoming', 'Montana'],
    N: ['Oregon', 'Washington', 'Idaho'],
    'RUS': ['Alaska'],
    'HAW': ['Hawaii'],
}
CAN = {
    'GBR': ['Ontario', 'Québec', 'New Brunswick', 'Nova Scotia', 'Prince Edward Island', 'Newfoundland and Labrador'],
    'HBC': ['Manitoba', 'Saskatchewan', 'Alberta', 'British Columbia', 'Northwest Territories', 'Nunavut', 'Yukon'],
}
CHL_MAPUCHE = ['La Araucanía', 'Los Ríos']
CHL_NATIVE = ['Aisén del General Carlos Ibáñez del Campo', 'Magallanes y Antártica Chilena']
ARG = {
    'MAP': ['La Pampa', 'Neuquén'],
    N: ['Chaco', 'Formosa', 'Río Negro', 'Chubut', 'Santa Cruz', 'Tierra del Fuego'],
    'PGY': ['Misiones'],
}
IND = {
    'HYD': ['Telangana'],
    'MYS': ['Karnataka'],
    'TRA': ['Kerala'],
    'GWA': ['Madhya Pradesh'],
    'BAR': ['Gujarat', 'Dadra and Nagar Haveli and Daman and Diu'],
    'RAJ': ['Rajasthan'],
    'SIK': ['Punjab', 'Jammu and Kashmir', 'Ladakh', 'Himachal Pradesh', 'Chandigarh'],
    'POR': ['Goa'],
    'FRA': ['Puducherry'],
    N: ['Arunachal Pradesh', 'Nagaland', 'Mizoram', 'Andaman and Nicobar', 'Lakshadweep', 'Sikkim'],
    'OUD': [],
}
PAK = {'SND': ['Sind'], 'SIK': ['Punjab', 'K.P.', 'Azad Kashmir', 'Northern Areas', 'F.C.T.'], 'AFG': ['Baluchistan', 'F.A.T.A.']}
MMR = {'EIC': ['Rakhine', 'Tanintharyi']}
MYS = {'GBR': ['Pulau Pinang', 'Melaka', 'Labuan'], 'SIA': ['Kedah', 'Perlis', 'Kelantan', 'Terengganu'], 'BRN': ['Sarawak', 'Sabah']}
IDN = {
    'NLD': ['Jawa Barat', 'Jawa Tengah', 'Jawa Timur', 'Yogyakarta', 'Jakarta Raya', 'Banten', 'Maluku', 'Maluku Utara', 'Sumatera Barat',
            'Lampung', 'Bengkulu', 'Sumatera Selatan', 'Bangka-Belitung', 'Kepulauan Riau', 'Riau', 'Sulawesi Selatan', 'Sulawesi Utara', 'Gorontalo',
            'Kalimantan Barat', 'Kalimantan Selatan', 'Jambi'],
    'ACE': ['Aceh'],
}
KAZ = {'RUS': ['North Kazakhstan', 'Qostanay', 'Pavlodar', 'East Kazakhstan', 'Aqmola', 'Astana', 'Qaraghandy', 'Aqtöbe', 'West Kazakhstan', 'Atyrau', 'Mangghystau'],
       'KOK': ['South Kazakhstan', 'Qyzylorda', 'Zhambyl']}
UZB = {'KHI': ['Khorezm', 'Karakalpakstan'], 'KOK': ['Tashkent', 'Ferghana', 'Andijon', 'Namangan', 'Sirdaryo'],
       'BUK': ['Bukhoro', 'Samarkand', 'Navoi', 'Kashkadarya', 'Surkhandarya', 'Jizzakh']}
SAU = {'NJD': ['Ar Riyad', 'Al Quassim', "Ha'il", 'Ash Sharqiyah'], N: ['`Asir', 'Jizan', 'Najran', 'Al Bahah']}
ZAF = {'GBR': ['Western Cape', 'Eastern Cape', 'Northern Cape'], 'ZUL': ['KwaZulu-Natal']}
GHA = {'GBR': ['Central', 'Greater Accra'], 'ASH': ['Ashanti', 'Brong Ahafo', 'Eastern', 'Western']}
BEN = {'DAH': ['Zou', 'Atlantique', 'Littoral', 'Ouémé', 'Plateau', 'Kouffo', 'Mono', 'Collines']}
NGA = {'SOK': ['Sokoto', 'Kano', 'Katsina', 'Zamfara', 'Kebbi', 'Kaduna', 'Jigawa', 'Bauchi', 'Gombe', 'Niger', 'Kwara', 'Adamawa', 'Federal Capital Territory', 'Nassarawa', 'Taraba'],
       'KBO': ['Borno', 'Yobe']}
ETH = {'ETH': ['Tigray', 'Amhara', 'Addis Ababa', 'Oromiya']}
ERI = {'OTT': ['Semenawi Keyih Bahri', 'Debubawi Keyih Bahri']}
KEN = {'OMA': ['Coast']}
TZA = {'OMA': ['Kaskazini-Pemba', 'Kusini-Pemba', 'Kaskazini-Unguja', 'Zanzibar South and Central', 'Zanzibar West', 'Dar-Es-Salaam', 'Pwani', 'Tanga', 'Lindi', 'Mtwara']}
MOZ = {'POR': ['Maputo', 'Inhambane', 'Sofala', 'Zambezia', 'Nampula', 'Tete']}
AGO = {'POR': ['Luanda', 'Bengo', 'Cuanza Norte', 'Benguela', 'Cuanza Sul', 'Malanje']}
SEN = {'FRA': ['Dakar', 'Saint-Louis']}
SLE = {'GBR': ['Western']}
YEM = {'GBR': ['`Adan']}
KHM = {'SIA': ['Batdâmbâng', 'Siemréab', 'Bântéay Méanchey', 'Otdar Mean Chey', 'Krong Pailin']}
SDN = {'EGY': ['Khartoum', 'River Nile', 'Northern', 'Red Sea', 'Kassala', 'Gezira', 'Sennar', 'White Nile', 'Blue Nile', 'Gedarif', 'North Kordufan']}
DZA_SAHARA = ['Adrar', 'Tamanghasset', 'Illizi', 'Tindouf', 'Ouargla', 'Béchar', 'Ghardaïa', 'El Oued']

COUNTRY = {
    # Americas
    'MEX': 'MEX', 'GTM': 'CAM', 'SLV': 'CAM', 'HND': 'CAM', 'NIC': 'CAM', 'CRI': 'CAM', 'BLZ': 'GBR', 'PAN': 'NGR', 'COL': 'NGR',
    'VEN': 'VEN', 'ECU': 'ECU', 'PER': 'PEU', 'BOL': 'BOL', 'CHL': 'CHL', 'ARG': 'ARG', 'URY': 'URU', 'PRY': 'PGY', 'BRA': 'BRA',
    'GUY': 'GBR', 'SUR': 'NLD', 'FLK': 'GBR', 'CUB': 'ESP', 'PRI': 'ESP', 'DOM': 'HAI', 'HTI': 'HAI', 'JAM': 'GBR', 'BHS': 'GBR',
    'TTO': 'GBR', 'BRB': 'GBR', 'ATG': 'GBR', 'KNA': 'GBR', 'LCA': 'GBR', 'VCT': 'GBR', 'GRD': 'GBR', 'DMA': 'GBR', 'BMU': 'GBR',
    'CYM': 'GBR', 'TCA': 'GBR', 'VGB': 'GBR', 'AIA': 'GBR', 'MSR': 'GBR', 'ABW': 'NLD', 'CUW': 'NLD', 'SXM': 'NLD', 'MAF': 'FRA',
    'BLM': 'SWE', 'VIR': 'DEN', 'GRL': 'DEN', 'SPM': 'FRA', 'USG': 'ESP',
    # Africa
    'SDN': N, 'SDS': N, 'MRT': N, 'SAH': N, 'GMB': 'GBR', 'GNB': 'POR', 'GIN': N, 'LBR': 'LBR', 'CIV': N, 'TGO': N, 'BFA': N,
    'MLI': N, 'NER': N, 'TCD': N, 'CMR': N, 'GAB': N, 'GNQ': N, 'COG': N, 'COD': N, 'CAF': N, 'STP': 'POR', 'AGO': N, 'CPV': 'POR',
    'DJI': 'SOM', 'SOM': 'SOM', 'SOL': 'SOM', 'UGA': N, 'RWA': N, 'BDI': N, 'MWI': N, 'ZMB': N, 'ZWE': 'NDE', 'NAM': N, 'BWA': N,
    'LSO': N, 'SWZ': N, 'MDG': 'MER', 'COM': N, 'MUS': 'GBR', 'SYC': 'GBR', 'SHN': 'GBR', 'MOZ': N, 'KEN': N, 'TZA': N, 'ETH': N,
    'ERI': 'ETH', 'SEN': N, 'SLE': N, 'GHA': N, 'BEN': N, 'NGA': N, 'ZAF': N,
    # Arabia, Persia, Central Asia
    'YEM': 'YEM', 'OMN': 'OMA', 'ARE': N, 'QAT': N, 'BHR': N, 'AFG': 'AFG', 'TKM': N, 'TJK': 'BUK', 'KGZ': 'KOK', 'SAU': 'OTT',
    # South and East Asia
    'IND': 'EIC', 'PAK': 'SIK', 'BGD': 'EIC', 'LKA': 'GBR', 'NPL': 'NEP', 'BTN': N, 'MDV': N, 'MMR': 'BUR', 'THA': 'SIA',
    'LAO': 'SIA', 'KHM': 'VNM', 'VNM': 'VNM', 'MYS': 'MAL', 'SGP': 'GBR', 'BRN': 'BRN', 'IDN': N, 'TLS': 'POR', 'PHL': 'ESP',
    'CHN': 'CHN', 'MNG': 'CHN', 'TWN': 'CHN', 'HKG': 'CHN', 'MAC': 'POR', 'JPN': 'JAP', 'KOR': 'KOR', 'PRK': 'KOR',
    'UZB': 'BUK', 'KAZ': 'RUS',
    # Oceania
    'NZL': N, 'PNG': N, 'FJI': N, 'PYF': N, 'NCL': N, 'SLB': N, 'VUT': N, 'WSM': N, 'TON': N, 'GUM': 'ESP', 'MNP': 'ESP',
    'PLW': 'ESP', 'FSM': 'ESP', 'MHL': N, 'KIR': N, 'TUV': N, 'NRU': N, 'COK': N, 'NIU': N, 'ASM': N, 'WLF': N, 'NFK': 'GBR',
    'PCN': 'GBR', 'AUS': N,
}

# not on the map: Antarctic and sub-Antarctic, uninhabited reefs and military enclaves
EXCLUDED = {'ATA', 'ATF', 'HMD', 'SGS', 'IOT', 'UMI', 'CLP', 'CSI', 'PGA', 'ATC', 'IOA', 'KAB', 'KAS', 'SJM', 'BVT', 'SPI', 'KIR'}


def owner_world(country, name, lon, lat):
    c, n = country, name
    if c == 'USA':
        return _by_name(USA, n, 'USA')
    if c == 'CAN':
        return _by_name(CAN, n, 'HBC')
    if c == 'CHL':
        return 'MAP' if n in CHL_MAPUCHE else N if n in CHL_NATIVE else 'CHL'
    if c == 'ARG':
        return _by_name(ARG, n, 'ARG')
    if c == 'IND':
        return _by_name(IND, n, 'EIC')
    if c == 'PAK':
        return _by_name(PAK, n, 'SIK')
    if c == 'MMR':
        return _by_name(MMR, n, 'BUR')
    if c == 'MYS':
        return _by_name(MYS, n, 'MAL')
    if c == 'IDN':
        return _by_name(IDN, n, N)
    if c == 'KAZ':
        return _by_name(KAZ, n, N)
    if c == 'UZB':
        return _by_name(UZB, n, 'BUK')
    if c == 'SAU':
        return _by_name(SAU, n, 'OTT')
    if c == 'ZAF':
        return _by_name(ZAF, n, N)
    if c == 'GHA':
        return _by_name(GHA, n, N)
    if c == 'BEN':
        return _by_name(BEN, n, N)
    if c == 'NGA':
        return _by_name(NGA, n, N)
    if c == 'ETH':
        return _by_name(ETH, n, N)
    if c == 'ERI':
        return _by_name(ERI, n, 'ETH')
    if c == 'KEN':
        return _by_name(KEN, n, N)
    if c == 'TZA':
        return _by_name(TZA, n, N)
    if c == 'MOZ':
        return _by_name(MOZ, n, N)
    if c == 'AGO':
        return _by_name(AGO, n, N)
    if c == 'SEN':
        return _by_name(SEN, n, N)
    if c == 'SLE':
        return _by_name(SLE, n, N)
    if c == 'YEM':
        return _by_name(YEM, n, 'YEM')
    if c == 'KHM':
        return _by_name(KHM, n, 'VNM')
    if c == 'SDN':
        return _by_name(SDN, n, N)
    if c == 'PHL':
        return N if lat < 8.3 and lon > 121.8 else 'ESP'  # Muslim Mindanao and Sulu stay outside Spanish rule
    if c == 'RUS':
        if lon > 127 and lat < 53.5:
            return 'CHN'  # Amur and Ussuri, Qing until 1858–60
        if lon > 141.5 and 45 < lat < 55 and lon < 145:
            return N  # Sakhalin
        return 'RUS'
    if c == 'DZA':
        return 'TUA' if name in DZA_SAHARA else None
    if c == 'FRA':
        # overseas: Guiana, Martinique, Guadeloupe, Réunion are French in 1840; Mayotte only from 1841
        return N if (lat < -12 and lat > -13.2 and lon > 44.8) else 'FRA'
    if c == 'ESP':
        return 'ESP'
    if c == 'PRT':
        return 'POR'
    if c == 'NLD':
        return 'NLD'
    if c in COUNTRY:
        return COUNTRY[c]
    return None
