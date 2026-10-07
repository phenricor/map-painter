"""Sovereignty on 1 January 1840 for every source unit.

This file IS the curated ownership table (docs/02-map.md § 2 `ownership-1840.csv`):
rules by country + explicit name lists + coarse historical polygons where modern
units cross 1840 borders. stage1 also writes the resulting table to
`ownership-1840.csv` for review. Approximations are listed in APPROXIMATIONS.md.
"""
from shapely.geometry import Point, Polygon

# --- coarse historical polygons (lon, lat), used only to classify unit centroids ---
CONGRESS_POLAND = Polygon([
    (18.75, 52.95), (19.2, 53.1), (19.7, 53.15), (20.2, 53.15), (20.7, 53.2), (21.3, 53.3), (21.9, 53.45),
    (22.3, 53.55), (22.6, 53.9), (22.75, 54.3), (22.85, 55.05), (26.0, 55.5), (26.0, 50.2), (24.1, 50.42),
    (23.7, 50.4), (23.0, 50.4), (22.4, 50.55), (21.85, 50.66), (21.6, 50.52), (21.2, 50.33), (20.8, 50.25),
    (20.3, 50.2), (20.05, 50.2), (19.85, 50.27), (19.5, 50.28), (19.22, 50.3), (19.15, 50.45), (18.95, 50.75),
    (18.6, 51.0), (18.2, 51.25), (18.0, 51.55), (17.95, 51.8), (17.85, 52.3), (18.45, 52.5), (18.7, 52.8),
])
GALICIA_AUS = Polygon([
    (18.45, 49.75), (18.9, 49.88), (19.15, 49.97), (19.3, 50.0), (19.55, 49.98), (19.95, 49.98), (20.1, 50.05),
    (20.3, 50.15), (20.8, 50.2), (21.2, 50.3), (21.6, 50.5), (21.85, 50.65), (22.4, 50.55), (23.0, 50.4),
    (23.7, 50.4), (24.3, 50.42), (25.5, 50.4), (25.5, 48.9), (22.5, 48.9), (19.0, 49.2), (18.4, 49.4),
])
KRAKOW_FREE_CITY = Polygon([
    (19.25, 50.05), (19.3, 50.26), (19.85, 50.26), (20.08, 50.12), (19.97, 50.0), (19.55, 49.99),
])

# --- Germany (geoBoundaries ADM3 Kreise), by Land and name fragments ---
def _has(name, frags):
    return any(f in name for f in frags)

def owner_deu(name, land, lon, lat):
    n = name
    if land == 'Bayern':
        if _has(n, ['Coburg']):
            return 'THU'
        return 'BAV'
    if land == 'Berlin' or land == 'Brandenburg':
        return 'PRU'
    if land == 'Hamburg':
        return 'HAM'
    if land == 'Bremen':
        return 'BRE'
    if land == 'Nordrhein-Westfalen':
        return 'PRU'
    if land == 'Saarland':
        if _has(n, ['Saarpfalz']):
            return 'BAV'
        return 'PRU'
    if land == 'Schleswig-Holstein':
        if _has(n, ['Lübeck']):
            return 'LUB'
        if lon < 8.2:  # Heligoland is an exploded part of Pinneberg
            return 'GBR'
        return 'DEN'
    if land == 'Mecklenburg-Vorpommern':
        if _has(n, ['Vorpommern']):
            return 'PRU'
        return 'MEC'
    if land == 'Sachsen':
        if _has(n, ['Nordsachsen', 'Görlitz']):
            return 'PRU'
        return 'SAX'
    if land == 'Sachsen-Anhalt':
        if _has(n, ['Anhalt-Bitterfeld', 'Dessau']):
            return 'ANH'
        return 'PRU'
    if land == 'Thüringen':
        if _has(n, ['Erfurt', 'Nordhausen', 'Eichsfeld', 'Sömmerda', 'Unstrut-Hainich', 'Suhl', 'Kyffhäuser']):
            return 'PRU'
        if _has(n, ['Weimar', 'Eisenach', 'Jena', 'Wartburg']):
            return 'SWR'
        return 'THU'
    if land == 'Niedersachsen':
        if _has(n, ['Oldenburg', 'Ammerland', 'Cloppenburg', 'Vechta', 'Wesermarsch', 'Friesland', 'Delmenhorst', 'Wilhelmshaven']):
            return 'OLD'
        if _has(n, ['Braunschweig', 'Wolfenbüttel', 'Helmstedt', 'Salzgitter', 'Wolfsburg', 'Holzminden']):
            return 'BRU'
        if _has(n, ['Schaumburg']):
            return 'HEK'
        return 'HAN'
    if land == 'Hessen':
        if _has(n, ['Frankfurt am Main']):
            return 'FRK'
        if _has(n, ['Wiesbaden', 'Rheingau', 'Limburg', 'Hochtaunus', 'Main-Taunus', 'Lahn-Dill']):
            return 'NAS'
        if _has(n, ['Darmstadt', 'Offenbach', 'Groß-Gerau', 'Bergstraße', 'Odenwald', 'Gießen', 'Vogelsberg', 'Wetterau']):
            return 'HED'
        return 'HEK'
    if land == 'Rheinland-Pfalz':
        if _has(n, ['Kaiserslautern', 'Ludwigshafen', 'Frankenthal', 'Speyer', 'Neustadt an der Weinstraße', 'Landau',
                    'Pirmasens', 'Zweibrücken', 'Südliche Weinstraße', 'Südwestpfalz', 'Germersheim', 'Bad Dürkheim',
                    'Rhein-Pfalz', 'Kusel', 'Donnersberg']):
            return 'BAV'
        if _has(n, ['Mainz', 'Alzey', 'Worms']):
            return 'HED'
        if _has(n, ['Rhein-Lahn', 'Westerwald']):
            return 'NAS'
        if _has(n, ['Birkenfeld']):
            return 'OLD'
        return 'PRU'
    if land == 'Baden-Württemberg':
        if _has(n, ['Sigmaringen', 'Zollernalb']):
            return 'WUR'  # Hohenzollern principalities, modelled inside WUR with a flag (docs/07 § 1.3)
        if _has(n, ['Karlsruhe', 'Freiburg', 'Breisgau', 'Emmendingen', 'Ortenau', 'Rastatt', 'Baden-Baden', 'Pforzheim',
                    'Enzkreis', 'Mannheim', 'Heidelberg', 'Rhein-Neckar', 'Neckar-Odenwald', 'Main-Tauber', 'Lörrach',
                    'Waldshut', 'Konstanz', 'Schwarzwald-Baar']):
            return 'BAD'
        return 'WUR'
    raise ValueError(f'unhandled German unit {name} in {land}')


def owner_pol(name, lon, lat):
    p = Point(lon, lat)
    if KRAKOW_FREE_CITY.contains(p):
        return 'KRA'
    if CONGRESS_POLAND.contains(p):
        return 'RUS'
    if GALICIA_AUS.contains(p):
        return 'AUS'
    return 'PRU'


ITALY = {
    'AUS': ['Varese', 'Como', 'Sondrio', 'Bozen', 'Belluno', 'Udine', 'Gorizia', 'Trieste', 'Venezia', 'Padova', 'Rovigo',
            'Bergamo', 'Brescia', 'Cremona', 'Mantova', 'Milano', 'Lecco', 'Monza e Brianza', 'Lodi', 'Trento', 'Vicenza',
            'Verona', 'Treviso', 'Pordenone'],
    'SAR': ['Aoste', 'Verbano-Cusio-Ossola', 'Imperia', 'Cuneo', 'Turin', 'La Spezia', 'Genova', 'Savona', 'Carbonia-Iglesias',
            'Sassari', 'Nuoro', 'Olbia-Tempio', 'Oristrano', 'Medio Campidano', 'Cagliari', 'Ogliastra', 'Asti', 'Vercelli',
            'Pavia', 'Novara', 'Alessandria', 'Biella'],
    'PAR': ['Piacenza', 'Parma'],
    'MOD': ['Reggio Emilia', 'Modena', 'Massa-Carrara'],
    'LUC': ['Lucca'],
    'TUS': ['Grosseto', 'Livorno', 'Pisa', 'Siena', 'Arezzo', 'Firenze', 'Pistoia', 'Prato'],
    'PAP': ['Rimini', 'Pesaro e Urbino', 'Ferrara', 'Ravenna', 'Forlì-Cesena', 'Ancona', 'Macerata', 'Fermo', 'Ascoli Piceno',
            'Latina', 'Roma', 'Viterbo', 'Rieti', 'Bologna', 'Terni', 'Perugia', 'Frosinone', 'Benevento'],
}
ROMANIA = {
    'AUS': ['Satu Mare', 'Arad', 'Bihor', 'Timis', 'Caras-Severin', 'Suceava', 'Maramures', 'Cluj', 'Bistrita-Nasaud', 'Salaj',
            'Hunedoara', 'Covasna', 'Brasov', 'Sibiu', 'Mures', 'Harghita', 'Alba'],
    'WAL': ['Mehedinti', 'Dolj', 'Calarasi', 'Teleorman', 'Giurgiu', 'Olt', 'Dâmbovita', 'Ilfov', 'Arges', 'Gorj', 'Vâlcea',
            'Prahova', 'Buzau', 'Braila', 'Ialomita', 'Bucharest'],
    'MOL': ['Botosani', 'Iasi', 'Vaslui', 'Galati', 'Vrancea', 'Neamt', 'Bacau'],
    'OTT': ['Constanta', 'Tulcea'],
}
SERBIA_AUS = ['Severno-Backi', 'Zapadno-Backi', 'Severno-Banatski', 'Sremski', 'Južno-Backi', 'Srednje-Banatski', 'Južno-Banatski']
SERBIA_OTT = ['Pcinjski', 'Pirotski', 'Jablanicki', 'Raški', 'Toplicki', 'Nišavski']
MONTENEGRO = {'MNT': ['Cetinje', 'Danilovgrad', 'Kolašin', 'Šavnik'],
              'AUS': ['Herceg Novi', 'Kotor', 'Tivat', 'Budva']}
GREECE = {'GRE': ['Stereá Elláda', 'Attiki', 'Peloponnisos', 'Dytiki Ellada'], 'GBR': ['Ionioi Nisoi'], 'EGY': ['Kriti']}
ALGERIA_FRA = ['Alger', 'Blida', 'Boumerdès', 'Tipaza', 'Oran', 'Annaba', 'El Tarf', 'Skikda', 'Béjaïa', 'Constantine', 'Mostaganem']
TURKEY_EGY = ['Hatay', 'Adana', 'Osmaniye', 'Gaziantep', 'Kilis', 'Mersin']
SYRIA_OTT = ['Hasaka (Al Haksa)', 'Ar Raqqah', 'Dayr Az Zawr']
UKRAINE_AUS = ["L'viv", "Ternopil'", "Ivano-Frankivs'k", 'Chernivtsi', 'Transcarpathia']
RUSSIA = {'PRU': ['Kaliningrad'], 'CAU': ['Dagestan', 'Chechnya', 'Ingush', 'Adygey']}
GEORGIA_OTT = ['Ajaria']

COUNTRY_DEFAULT = {
    'GBR': 'GBR', 'IRL': 'GBR', 'IMN': 'GBR', 'JEY': 'GBR', 'GGY': 'GBR', 'GIB': 'GBR', 'MLT': 'GBR',
    'FRA': 'FRA', 'ESP': 'ESP', 'AND': 'ESP', 'PRT': 'POR', 'BEL': 'BEL', 'NLD': 'NLD', 'LUX': 'LUX',
    'CHE': 'SWI', 'LIE': 'AUS', 'AUT': 'AUS', 'CZE': 'AUS', 'SVK': 'AUS', 'HUN': 'AUS', 'SVN': 'AUS', 'HRV': 'AUS',
    'DNK': 'DEN', 'FRO': 'DEN', 'ISL': 'DEN', 'SWE': 'SWE', 'NOR': 'NOR', 'FIN': 'RUS', 'ALD': 'RUS',
    'EST': 'RUS', 'LVA': 'RUS', 'LTU': 'RUS', 'BLR': 'RUS', 'UKR': 'RUS', 'MDA': 'RUS', 'RUS': 'RUS',
    'ARM': 'RUS', 'AZE': 'RUS', 'GEO': 'RUS',
    'BIH': 'OTT', 'KOS': 'OTT', 'ALB': 'OTT', 'MKD': 'OTT', 'BGR': 'OTT', 'TUR': 'OTT', 'CYP': 'OTT', 'CYN': 'OTT',
    'ESB': 'OTT', 'WSB': 'OTT',  # British bases on Cyprus
    'IRQ': 'OTT', 'KWT': 'OTT', 'SAU': 'OTT', 'LBY': 'OTT',
    'SYR': 'EGY', 'LBN': 'EGY', 'ISR': 'EGY', 'PSX': 'EGY', 'JOR': 'EGY', 'EGY': 'EGY',
    'TUN': 'TUN', 'DZA': 'ALG', 'MAR': 'MOR', 'SAH': 'MOR',
    'IRN': 'PER', 'SRB': 'SRB', 'MNE': 'OTT', 'ROU': None, 'GRC': 'OTT', 'ITA': None,
    'SMR': 'PAP', 'VAT': 'PAP', 'MCO': 'SAR',
    'KAZ': 'RUS',
}

EXCLUDED_COUNTRIES = {'UZB', 'TKM', 'QAT', 'BHR', 'ARE', 'OMN', 'YEM', 'SDN', 'MLI', 'NER', 'TCD', 'MRT', 'ATA', 'GRL', 'SJM', 'CAN', 'USA'}


def excluded_ne(country, name, lon, lat):
    if country in EXCLUDED_COUNTRIES:
        return True
    if country == 'KAZ' and name not in ('West Kazakhstan', 'Atyrau'):
        return True
    if country == 'RUS' and (lon > 60.0 or name in ('Sverdlovsk', 'Chelyabinsk')):
        return True
    if country == 'IRN' and lon > 55.0:
        return True
    # docs/02 § 4.1: west Persia up to 55°E south of 40°N; nothing east of 62°E
    if lon > 62.0:
        return True
    return False


def owner_ne(country, name, lon, lat):
    if country == 'ITA':
        for s, names in ITALY.items():
            if name in names:
                return s
        return 'SIC'
    if country == 'ROU':
        for s, names in ROMANIA.items():
            if name in names:
                return s
        raise ValueError(f'unhandled ROU {name}')
    if country == 'SRB':
        if name in SERBIA_AUS:
            return 'AUS'
        if name in SERBIA_OTT:
            return 'OTT'
        return 'SRB'
    if country == 'MNE':
        for s, names in MONTENEGRO.items():
            if name in names:
                return s
        return 'OTT'
    if country == 'GRC':
        for s, names in GREECE.items():
            if name in names:
                return s
        if name == 'Notio Aigaio':
            return 'OTT' if lon > 26.5 else 'GRE'  # Dodecanese vs Cyclades (per exploded island)
        return 'OTT'
    if country == 'DZA':
        return 'FRA' if name in ALGERIA_FRA else 'ALG'
    if country == 'TUR':
        return 'EGY' if name in TURKEY_EGY else 'OTT'
    if country == 'SYR':
        return 'OTT' if name in SYRIA_OTT else 'EGY'
    if country == 'UKR':
        return 'AUS' if name in UKRAINE_AUS else 'RUS'
    if country == 'RUS':
        for s, names in RUSSIA.items():
            if name in names:
                return s
        return 'RUS'
    if country == 'GEO':
        return 'OTT' if name in GEORGIA_OTT else 'RUS'
    if country == 'LTU':
        return 'PRU' if name == 'Klaipedos' else 'RUS'
    if country == 'FRA':
        return 'SAR' if name in ('Savoie', 'Haute-Savoie', 'Alpes-Maritimes') else 'FRA'
    if country in COUNTRY_DEFAULT and COUNTRY_DEFAULT[country]:
        return COUNTRY_DEFAULT[country]
    raise ValueError(f'unhandled country {country} ({name})')


# Countries for which a multi-part unit is exploded and each part classified on its own.
EXPLODE_BY_PART = {('GRC', 'Notio Aigaio'), ('DEU', 'Pinneberg')}

# Units never fused with neighbours (docs/02 § 4.2 keep.txt): matched by key-place id contained in them.
KEEP_KEYPLACES = {
    'PROV_MALTA', 'PROV_HELIGOLAND', 'PROV_GIBRALTAR', 'PROV_CORFU', 'PROV_CRETE', 'PROV_CYPRUS', 'PROV_CORSICA',
    'PROV_MAJORCA', 'PROV_JERSEY', 'PROV_SIGMARINGEN', 'PROV_NEUCHATEL', 'PROV_BENEVENTO', 'PROV_ALAND', 'PROV_FAROE',
    'PROV_KRAKOW', 'PROV_FRANKFURT', 'PROV_LUBECK', 'PROV_HAMBURG', 'PROV_BREMEN', 'PROV_LUXEMBOURG', 'PROV_LUCCA',
    'PROV_RHODES', 'PROV_SYROS', 'PROV_EUBOEA',
}
