"""World content of 1840 outside the Europe box (docs/11 §§ 9, W5–W7): cultures, religions, states, rulers, key
places, and the per-province defaults the map pipeline uses where there is no curated row (culture, religion,
population, development, terrain). Run `python3 src/world_content.py` to write the content files; stage1/stage3
import the tables.

Numbers are estimates of 1840 (population in thousands), good to an order of magnitude; see APPROXIMATIONS.md.
"""
import json, os, sys, unicodedata, re

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.join(HERE, '..', '..', '..')
CONTENT = os.path.join(REPO, 'packages', 'content')

# ------------------------------------------------------------------ cultures and religions
CULTURES = [
    # Americas
    ('yankee', 'Ianque', 'american', '#5b7fa6'), ('afro_american', 'Afro-americano', 'american', '#7a5c3e'),
    ('french_canadian', 'Franco-canadense', 'latin', '#5a72c8'), ('mexican', 'Mexicano', 'latin', '#3f8f5a'),
    ('central_american', 'Centro-americano', 'latin', '#4aa07a'), ('mesoamerican', 'Mesoamericano', 'american', '#a07a3f'),
    ('colombian', 'Neogranadino', 'latin', '#c9b03a'), ('venezuelan', 'Venezuelano', 'latin', '#d0903a'),
    ('andean_creole', 'Crioulo andino', 'latin', '#b0573a'), ('quechua', 'Quíchua', 'american', '#8a4a2a'),
    ('chilean', 'Chileno', 'latin', '#a03a4a'), ('platine', 'Platino', 'latin', '#6ab0d8'), ('guarani', 'Guarani', 'american', '#5a9a3a'),
    ('brazilian', 'Brasileiro', 'latin', '#3aa04a'), ('afro_brazilian', 'Afro-brasileiro', 'american', '#6a5a2a'),
    ('afro_caribbean', 'Afro-caribenho', 'american', '#8a6a3a'), ('haitian', 'Haitiano', 'american', '#3a4aa0'),
    ('mapuche', 'Mapuche', 'american', '#7a3a2a'), ('comanche', 'Comanche', 'american', '#b0703a'), ('lakota', 'Lakota', 'american', '#9a5a3a'),
    ('north_american_native', 'Nativo norte-americano', 'american', '#8a6a4a'), ('amazonian', 'Amazônico', 'american', '#4a7a3a'),
    ('patagonian', 'Patagônico', 'american', '#9a8a6a'), ('inuit', 'Inuíte', 'american', '#a0b0c0'), ('hawaiian', 'Havaiano', 'oceanian', '#3ab0a0'),
    # Africa
    ('amhara', 'Amárico', 'african', '#a06a3a'), ('oromo', 'Oromo', 'african', '#8a7a3a'), ('somali', 'Somali', 'african', '#c0a060'),
    ('hausa', 'Hauçá', 'african', '#a08a4a'), ('fulani', 'Fula', 'african', '#b09a5a'), ('kanuri', 'Canúri', 'african', '#8a6a5a'),
    ('yoruba', 'Iorubá', 'african', '#6a4a8a'), ('igbo', 'Ibo', 'african', '#5a6a8a'), ('akan', 'Acã', 'african', '#c08a2a'),
    ('fon', 'Fon', 'african', '#9a4a4a'), ('mande', 'Mandinga', 'african', '#7a8a3a'), ('wolof', 'Uolofe', 'african', '#6a8a5a'),
    ('mossi', 'Mossi', 'african', '#8a5a3a'), ('tuareg', 'Tuaregue', 'african', '#c0b08a'), ('zulu', 'Zulu', 'african', '#5a3a2a'),
    ('xhosa', 'Xhosa', 'african', '#6a4a3a'), ('sotho', 'Soto', 'african', '#7a5a4a'), ('tswana', 'Tsuana', 'african', '#8a6a5a'),
    ('shona', 'Xona', 'african', '#6a5a3a'), ('ndebele', 'Ndebele', 'african', '#4a3a2a'), ('swahili', 'Suaíli', 'african', '#3a8a8a'),
    ('east_bantu', 'Banto oriental', 'african', '#5a7a5a'), ('kongo', 'Congo', 'african', '#4a6a4a'), ('central_bantu', 'Banto centro-africano', 'african', '#3a5a3a'),
    ('nilotic', 'Nilótico', 'african', '#6a3a3a'), ('malagasy', 'Malgaxe', 'african', '#8a3a6a'), ('afrikaner', 'Africâner', 'germanic', '#d0a050'),
    ('khoisan', 'Coissã', 'african', '#b09070'), ('nubian', 'Núbio', 'african', '#9a6a4a'),
    # Asia
    ('han', 'Chinês han', 'asian', '#c0392b'), ('manchu', 'Manchu', 'asian', '#d35400'), ('mongol', 'Mongol', 'asian', '#a0522d'),
    ('tibetan', 'Tibetano', 'asian', '#b8860b'), ('uyghur', 'Uigur', 'asian', '#6b8e23'), ('japanese', 'Japonês', 'asian', '#e05a5a'),
    ('korean', 'Coreano', 'asian', '#5a8ae0'), ('vietnamese', 'Vietnamita', 'asian', '#e0a03a'), ('khmer', 'Khmer', 'asian', '#a0703a'),
    ('lao', 'Laosiano', 'asian', '#c0a03a'), ('thai', 'Tailandês', 'asian', '#3a7ae0'), ('burmese', 'Birmanês', 'asian', '#7a3ae0'),
    ('malay', 'Malaio', 'asian', '#3aa07a'), ('javanese', 'Javanês', 'asian', '#2a8a5a'), ('balinese', 'Balinês', 'asian', '#c06a3a'),
    ('filipino', 'Filipino', 'asian', '#4a6ad0'), ('moro', 'Moro', 'asian', '#3a7a4a'), ('dayak', 'Daiaque', 'asian', '#5a8a3a'),
    ('papuan', 'Papua', 'oceanian', '#6a4a3a'), ('hindustani', 'Hindustâni', 'indian', '#e08a3a'), ('bengali', 'Bengali', 'indian', '#3ab07a'),
    ('marathi', 'Marata', 'indian', '#d0703a'), ('gujarati', 'Guzerate', 'indian', '#c0a04a'), ('rajasthani', 'Rajastâni', 'indian', '#c07a5a'),
    ('punjabi', 'Panjabi', 'indian', '#4a8ad0'), ('sindhi', 'Sindi', 'indian', '#4aa0b0'), ('pashtun', 'Pastó', 'asian', '#7a8a4a'),
    ('baloch', 'Balúchi', 'asian', '#9a8a5a'), ('tamil', 'Tâmil', 'indian', '#b03a5a'), ('telugu', 'Telugo', 'indian', '#a04a7a'),
    ('kannada', 'Canarês', 'indian', '#7a4aa0'), ('malayali', 'Malaiala', 'indian', '#3a8a6a'), ('oriya', 'Oriá', 'indian', '#c08a6a'),
    ('nepali', 'Nepalês', 'indian', '#a03a3a'), ('sinhalese', 'Cingalês', 'indian', '#c0a07a'), ('assamese', 'Assamês', 'indian', '#6a9a5a'),
    ('uzbek', 'Usbeque', 'asian', '#4a9a8a'), ('tajik', 'Tajique', 'asian', '#5a8a9a'), ('turkmen', 'Turcomano', 'asian', '#8a9a5a'),
    ('kyrgyz', 'Quirguiz', 'asian', '#7a6a9a'), ('siberian', 'Siberiano nativo', 'asian', '#7a9ab0'),
    # Oceania
    ('aboriginal', 'Aborígine', 'oceanian', '#a05a2a'), ('maori', 'Maori', 'oceanian', '#4a3a5a'), ('polynesian', 'Polinésio', 'oceanian', '#2ab0c0'),
    ('melanesian', 'Melanésio', 'oceanian', '#4a6a7a'), ('micronesian', 'Micronésio', 'oceanian', '#3a9ab0'),
]
RELIGIONS = [
    ('hindu', 'Hindu', '#e07a2a', 'other'), ('sikh', 'Sikh', '#2a6ae0', 'other'), ('mahayana', 'Budista maaiana', '#e0c02a', 'other'),
    ('theravada', 'Budista teravada', '#d0a020', 'other'), ('confucian', 'Confucionista', '#c04a2a', 'other'),
    ('shinto', 'Xintoísta', '#e04a6a', 'other'), ('animist', 'Animista', '#6a8a4a', 'other'), ('coptic', 'Ortodoxa etíope', '#8a3a7a', 'christian'),
]

# ------------------------------------------------------------------ key places (capitals and great cities; names in pt-BR)
KEYPLACES = [
    ('PROV_WASHINGTON', 'Washington', -77.04, 38.9), ('PROV_NEW_YORK', 'Nova York', -74.0, 40.71), ('PROV_BOSTON', 'Boston', -71.06, 42.36),
    ('PROV_PHILADELPHIA', 'Filadélfia', -75.16, 39.95), ('PROV_NEW_ORLEANS', 'Nova Orleans', -90.07, 29.95), ('PROV_CHARLESTON', 'Charleston', -79.93, 32.78),
    ('PROV_AUSTIN', 'Austin', -97.74, 30.27), ('PROV_SAN_FRANCISCO', 'São Francisco', -122.42, 37.77), ('PROV_SANTA_FE', 'Santa Fé', -105.94, 35.69),
    ('PROV_QUEBEC', 'Quebec', -71.21, 46.81), ('PROV_TORONTO', 'Toronto', -79.38, 43.65), ('PROV_HALIFAX', 'Halifax', -63.57, 44.65),
    ('PROV_FORT_GARRY', 'Forte Garry', -97.14, 49.9), ('PROV_SITKA', 'Sitca', -135.33, 57.05), ('PROV_HONOLULU', 'Honolulu', -157.86, 21.31),
    ('PROV_COMANCHERIA', 'Comanchería', -100.5, 38.5), ('PROV_PAHA_SAPA', 'Paha Sapa', -103.5, 44.0),
    ('PROV_MEXICO_CITY', 'Cidade do México', -99.13, 19.43), ('PROV_GUADALAJARA', 'Guadalajara', -103.35, 20.66), ('PROV_MERIDA', 'Mérida', -89.62, 20.97),
    ('PROV_MONTEREY', 'Monterey', -121.89, 36.6), ('PROV_GUATEMALA', 'Guatemala', -90.51, 14.63), ('PROV_SAN_SALVADOR', 'San Salvador', -89.19, 13.69),
    ('PROV_HAVANA', 'Havana', -82.37, 23.11), ('PROV_PORT_AU_PRINCE', 'Porto Príncipe', -72.34, 18.54), ('PROV_SANTO_DOMINGO', 'São Domingos', -69.93, 18.49),
    ('PROV_KINGSTON', 'Kingston', -76.79, 17.97), ('PROV_SAN_JUAN', 'San Juan', -66.1, 18.47),
    ('PROV_BOGOTA', 'Bogotá', -74.07, 4.71), ('PROV_PANAMA', 'Panamá', -79.52, 8.98), ('PROV_CARACAS', 'Caracas', -66.9, 10.48),
    ('PROV_QUITO', 'Quito', -78.47, -0.18), ('PROV_LIMA', 'Lima', -77.04, -12.05), ('PROV_CUZCO', 'Cuzco', -71.97, -13.53),
    ('PROV_SUCRE', 'Chuquisaca', -65.26, -19.03), ('PROV_LA_PAZ', 'La Paz', -68.15, -16.5), ('PROV_SANTIAGO_CHILE', 'Santiago do Chile', -70.65, -33.45),
    ('PROV_BUENOS_AIRES', 'Buenos Aires', -58.38, -34.6), ('PROV_CORDOBA_AR', 'Córdoba', -64.18, -31.42), ('PROV_MONTEVIDEO', 'Montevidéu', -56.16, -34.9),
    ('PROV_ASUNCION', 'Assunção', -57.58, -25.26), ('PROV_RIO', 'Rio de Janeiro', -43.17, -22.91), ('PROV_SALVADOR', 'Salvador', -38.5, -12.97),
    ('PROV_RECIFE', 'Recife', -34.88, -8.05), ('PROV_SAO_PAULO', 'São Paulo', -46.63, -23.55), ('PROV_PORTO_ALEGRE', 'Porto Alegre', -51.23, -30.03),
    ('PROV_BELEM', 'Belém', -48.5, -1.46), ('PROV_GEORGETOWN', 'Georgetown', -58.16, 6.8), ('PROV_PARAMARIBO', 'Paramaribo', -55.2, 5.85),
    ('PROV_CAYENNE', 'Caiena', -52.33, 4.92), ('PROV_ARAUCANIA', 'Araucanía', -72.6, -38.7), ('PROV_LAS_PAMPAS', 'Pampas', -65.0, -37.0),
    # Africa
    ('PROV_ADDIS', 'Ancober (Xoa)', 38.74, 9.03), ('PROV_GONDAR', 'Gondar', 37.47, 12.6), ('PROV_SOKOTO', 'Socoto', 5.24, 13.06),
    ('PROV_KANO', 'Kano', 8.52, 12.0), ('PROV_KUKAWA', 'Kukawa', 13.56, 12.92), ('PROV_KUMASI', 'Kumasi', -1.62, 6.69),
    ('PROV_ABOMEY', 'Abomé', 1.99, 7.18), ('PROV_LAGOS', 'Lagos', 3.38, 6.52), ('PROV_ULUNDI', 'Ulundi', 31.42, -28.31),
    ('PROV_CAPE_TOWN', 'Cidade do Cabo', 18.42, -33.92), ('PROV_ANTANANARIVO', 'Antananarivo', 47.52, -18.88), ('PROV_ZANZIBAR', 'Zanzibar', 39.2, -6.16),
    ('PROV_MONROVIA', 'Monróvia', -10.8, 6.3), ('PROV_LUANDA', 'Luanda', 13.23, -8.84), ('PROV_MOZAMBIQUE', 'Ilha de Moçambique', 40.74, -15.03),
    ('PROV_SAINT_LOUIS', 'Saint-Louis', -16.5, 16.03), ('PROV_FREETOWN', 'Freetown', -13.23, 8.48), ('PROV_CAPE_COAST', 'Cape Coast', -1.24, 5.1),
    ('PROV_KHARTOUM', 'Cartum', 32.53, 15.5), ('PROV_TIMBUKTU', 'Tombuctu', -3.0, 16.77), ('PROV_HOGGAR', 'Hoggar', 5.5, 23.0),
    ('PROV_MOGADISHU', 'Mogadíscio', 45.34, 2.05), ('PROV_BULAWAYO', 'Bulauaio', 28.58, -20.15), ('PROV_KONGO', 'Mbanza Congo', 14.25, -6.27),
    # Asia
    ('PROV_BEIJING', 'Pequim', 116.4, 39.9), ('PROV_NANJING', 'Nanquim', 118.8, 32.06), ('PROV_CANTON', 'Cantão', 113.26, 23.13),
    ('PROV_SHANGHAI', 'Xangai', 121.47, 31.23), ('PROV_HONG_KONG', 'Hong Kong', 114.17, 22.3), ('PROV_MACAU', 'Macau', 113.54, 22.2),
    ('PROV_MUKDEN', 'Mukden', 123.43, 41.8), ('PROV_LHASA', 'Lhasa', 91.11, 29.65), ('PROV_KASHGAR', 'Kashgar', 75.99, 39.47),
    ('PROV_URGA', 'Urga', 106.92, 47.92), ('PROV_EDO', 'Edo', 139.69, 35.69), ('PROV_KYOTO', 'Quioto', 135.77, 35.01),
    ('PROV_NAGASAKI', 'Nagasáqui', 129.87, 32.75), ('PROV_HANSEONG', 'Hanseong', 126.98, 37.57), ('PROV_HUE', 'Huế', 107.58, 16.46),
    ('PROV_HANOI', 'Hanói', 105.85, 21.03), ('PROV_SAIGON', 'Saigon', 106.7, 10.78), ('PROV_BANGKOK', 'Bangcoc', 100.5, 13.75),
    ('PROV_AVA', 'Ava', 96.0, 21.86), ('PROV_RANGOON', 'Rangum', 96.16, 16.84), ('PROV_KATHMANDU', 'Catmandu', 85.32, 27.72),
    ('PROV_LAHORE', 'Lahore', 74.34, 31.55), ('PROV_HYDERABAD_SINDH', 'Haiderabade do Sinde', 68.37, 25.38), ('PROV_KABUL', 'Cabul', 69.17, 34.53),
    ('PROV_KANDAHAR', 'Candaar', 65.71, 31.61), ('PROV_HERAT', 'Herat', 62.2, 34.35), ('PROV_BUKHARA', 'Bucara', 64.42, 39.77),
    ('PROV_SAMARKAND', 'Samarcanda', 66.96, 39.65), ('PROV_KHIVA', 'Quiva', 60.36, 41.38), ('PROV_KOKAND', 'Kokand', 70.94, 40.53),
    ('PROV_TASHKENT', 'Tasquente', 69.24, 41.3), ('PROV_CALCUTTA', 'Calcutá', 88.36, 22.57), ('PROV_DELHI', 'Délhi', 77.21, 28.61),
    ('PROV_BOMBAY', 'Bombaim', 72.88, 19.08), ('PROV_MADRAS', 'Madras', 80.27, 13.08), ('PROV_HYDERABAD_DECCAN', 'Haiderabade', 78.48, 17.38),
    ('PROV_MYSORE', 'Mysore', 76.64, 12.3), ('PROV_TRIVANDRUM', 'Trivandrum', 76.94, 8.52), ('PROV_LUCKNOW', 'Lucknow', 80.95, 26.85),
    ('PROV_GWALIOR', 'Gwalior', 78.18, 26.22), ('PROV_INDORE', 'Indore', 75.86, 22.72), ('PROV_BARODA', 'Baroda', 73.18, 22.31),
    ('PROV_JAIPUR', 'Jaipur', 75.79, 26.91), ('PROV_GOA', 'Goa', 73.83, 15.49), ('PROV_COLOMBO', 'Colombo', 79.86, 6.93),
    ('PROV_NAGPUR', 'Nagpur', 79.09, 21.15), ('PROV_DHAKA', 'Daca', 90.41, 23.81), ('PROV_SINGAPORE', 'Singapura', 103.82, 1.35),
    ('PROV_MALACCA', 'Malaca', 102.25, 2.19), ('PROV_JOHOR', 'Johor', 103.76, 1.49), ('PROV_BATAVIA', 'Batávia', 106.85, -6.2),
    ('PROV_ACEH', 'Achém', 95.32, 5.55), ('PROV_BRUNEI', 'Brunei', 114.94, 4.89), ('PROV_MANILA', 'Manila', 120.98, 14.6),
    ('PROV_DILI', 'Díli', 125.57, -8.56), ('PROV_RIYADH', 'Riad', 46.72, 24.71), ('PROV_SANAA', 'Saná', 44.21, 15.37),
    ('PROV_ADEN', 'Áden', 45.04, 12.79), ('PROV_MUSCAT', 'Mascate', 58.41, 23.59), ('PROV_IRKUTSK', 'Irkutsk', 104.28, 52.29),
    ('PROV_TOBOLSK', 'Tobolsk', 68.25, 58.2), ('PROV_OKHOTSK', 'Okhotsk', 143.24, 59.36),
    # Oceania
    ('PROV_SYDNEY', 'Sydney', 151.21, -33.87), ('PROV_HOBART', 'Hobart', 147.33, -42.88), ('PROV_ADELAIDE', 'Adelaide', 138.6, -34.93),
    ('PROV_PERTH', 'Perth', 115.86, -31.95), ('PROV_MELBOURNE', 'Melbourne', 144.96, -37.81), ('PROV_AUCKLAND', 'Auckland', 174.76, -36.85),
    ('PROV_TAHITI', 'Taiti', -149.57, -17.65), ('PROV_FIJI', 'Fiji', 178.44, -18.14),
]

# ------------------------------------------------------------------ states
# id, name, adjective, color, tier, government, ideology, culture, accepted, religion, capital key place,
# ruler (name, title, born, traits, persona), army (k, quality), navy (ships, quality, steam), literacy, industry,
# tech (industry, military, naval, admin), extra (flags, overlord/autonomy, sphere/influence, playable, notes, ...)
def S(id, name, adj, color, tier, gov, ideo, culture, religion, capital, ruler, army, navy, lit, ind, tech, **x):
    return dict(id=id, name=name, adj=adj, color=color, tier=tier, gov=gov, ideo=ideo, culture=culture, religion=religion,
                capital=capital, ruler=ruler, army=army, navy=navy, lit=lit, ind=ind, tech=tech, **x)

R = lambda name, title, born, traits, persona, **k: dict(name=name, title=title, born=born, traits=traits, persona=persona, **k)

STATES = [
    # ---------------- Americas
    S('USA', 'Estados Unidos', 'americano', '#3b5b92', 'secondary', 'republic', 'liberal', 'yankee', 'protestant', 'PROV_WASHINGTON',
      R('Martin Van Buren', 'Presidente dos Estados Unidos', '1782-12', ['shrewd', 'pragmatic'], 'Político de Nova York, mestre das máquinas partidárias, apelidado de "Pequeno Mago". Atravessa o pânico financeiro de 1837 e uma campanha difícil contra os whigs; evita a guerra e a anexação do Texas para não inflamar a questão da escravidão.'),
      (35, 55), (60, 55, True), 0.7, 25, (1.0, 0.8, 0.9, 0.9), accepted=['afro_american'], prestige=35, stability=30, tax='low', tariff='high',
      flags={'manifest_destiny': True}, notes='Destino manifesto: o Oeste, o Texas e o Oregon na mira.'),
    S('TEX', 'República do Texas', 'texano', '#b0583a', 'minor', 'republic', 'liberal', 'yankee', 'protestant', 'PROV_AUSTIN',
      R('Mirabeau B. Lamar', 'Presidente do Texas', '1798-08', ['ambitious', 'proud'], 'Poeta e soldado de San Jacinto, sonha com um Texas independente do Pacífico ao Golfo; despreza Houston, persegue os comanches e afunda a república em dívidas.'),
      (5, 45), (4, 40, False), 0.5, 1, (0.8, 0.7, 0.5, 0.7), accepted=['mexican'], prestige=10, stability=0, debtMonths=24),
    S('MEX', 'México', 'mexicano', '#3f8f5a', 'secondary', 'republic', 'conservative', 'mexican', 'catholic', 'PROV_MEXICO_CITY',
      R('Anastasio Bustamante', 'Presidente do México', '1780-07', ['cautious', 'authoritarian'], 'General conservador, médico de formação, que voltou ao poder em 1837. Governa um país quebrado, dividido entre centralistas e federalistas, com o Texas perdido e Yucatán em revolta.'),
      (40, 35), (8, 30, False), 0.15, 4, (0.6, 0.6, 0.5, 0.5), accepted=['mesoamerican'], prestige=20, stability=-20, debtMonths=30),
    S('CAM', 'América Central', 'centro-americano', '#4aa07a', 'minor', 'republic', 'liberal', 'central_american', 'catholic', 'PROV_GUATEMALA',
      R('Francisco Morazán', 'Chefe de Estado', '1792-10', ['charismatic', 'liberal'], 'Caudilho liberal hondurenho, último defensor da federação centro-americana, que se desfaz sob seus pés diante dos conservadores de Carrera.'),
      (6, 30), (0, 0, False), 0.1, 0.5, (0.5, 0.5, 0.3, 0.4), accepted=['mesoamerican'], prestige=5, stability=-40),
    S('NGR', 'Nova Granada', 'neogranadino', '#c9b03a', 'minor', 'republic', 'liberal', 'colombian', 'catholic', 'PROV_BOGOTA',
      R('José Ignacio de Márquez', 'Presidente de Nova Granada', '1793-09', ['scholar', 'cautious'], 'Jurista civil, primeiro presidente sem farda, às voltas com a Guerra dos Supremos, levantada pelos caudilhos regionais.'),
      (8, 30), (2, 25, False), 0.1, 0.8, (0.5, 0.5, 0.4, 0.5), prestige=8, stability=-25),
    S('VEN', 'Venezuela', 'venezuelano', '#d0903a', 'minor', 'republic', 'conservative', 'venezuelan', 'catholic', 'PROV_CARACAS',
      R('José Antonio Páez', 'Presidente da Venezuela', '1790-06', ['warlike', 'pragmatic'], 'Lanceiro dos llanos, herói da independência, que governa a Venezuela como um fazendeiro governa a sua estância.'),
      (8, 35), (3, 25, False), 0.1, 0.6, (0.5, 0.5, 0.4, 0.5), prestige=8, stability=10),
    S('ECU', 'Equador', 'equatoriano', '#c7a33a', 'minor', 'republic', 'conservative', 'andean_creole', 'catholic', 'PROV_QUITO',
      R('Juan José Flores', 'Presidente do Equador', '1800-07', ['ambitious', 'authoritarian'], 'General venezuelano que fez do Equador o seu feudo e sonha com uma monarquia apoiada pela Espanha.'),
      (5, 30), (1, 20, False), 0.1, 0.4, (0.5, 0.5, 0.4, 0.5), accepted=['quechua'], prestige=5, stability=0),
    S('PEU', 'Peru', 'peruano', '#b0573a', 'minor', 'republic', 'conservative', 'andean_creole', 'catholic', 'PROV_LIMA',
      R('Agustín Gamarra', 'Presidente do Peru', '1785-08', ['ambitious', 'warlike'], 'Marechal cuzquenho que derrubou a Confederação Peru-Boliviana e cobiça a Bolívia para si.'),
      (12, 35), (5, 30, False), 0.1, 1, (0.5, 0.5, 0.5, 0.5), accepted=['quechua'], prestige=10, stability=-10),
    S('BOL', 'Bolívia', 'boliviano', '#a04a3a', 'minor', 'republic', 'conservative', 'andean_creole', 'catholic', 'PROV_SUCRE',
      R('José Miguel de Velasco', 'Presidente da Bolívia', '1795-09', ['cautious'], 'General que voltou ao poder após a queda de Santa Cruz; governa entre conspirações de quartel.'),
      (6, 30), (0, 0, False), 0.08, 0.5, (0.5, 0.5, 0.2, 0.5), accepted=['quechua'], prestige=5, stability=-20),
    S('CHL', 'Chile', 'chileno', '#a03a4a', 'minor', 'republic', 'conservative', 'chilean', 'catholic', 'PROV_SANTIAGO_CHILE',
      R('José Joaquín Prieto', 'Presidente do Chile', '1786-08', ['just', 'pragmatic'], 'General da ordem portaliana, vencedor da Confederação; o Chile é a república mais estável do continente.'),
      (5, 45), (8, 45, False), 0.15, 0.8, (0.6, 0.6, 0.6, 0.6), prestige=12, stability=35),
    S('ARG', 'Confederação Argentina', 'argentino', '#6ab0d8', 'minor', 'confederation', 'reactionary', 'platine', 'catholic', 'PROV_BUENOS_AIRES',
      R('Juan Manuel de Rosas', 'Governador de Buenos Aires', '1793-03', ['authoritarian', 'shrewd', 'cruel'], 'Estancieiro e caudilho federal, "Restaurador das Leis", que governa pela mazorca e pelo culto pessoal; resiste ao bloqueio francês do Prata.'),
      (15, 40), (6, 35, False), 0.15, 1, (0.6, 0.6, 0.5, 0.5), prestige=15, stability=0),
    S('URU', 'Uruguai', 'uruguaio', '#7ac0e0', 'minor', 'republic', 'liberal', 'platine', 'catholic', 'PROV_MONTEVIDEO',
      R('Fructuoso Rivera', 'Presidente do Uruguai', '1784-10', ['ambitious', 'charismatic'], 'Caudilho colorado, aliado dos franceses e dos unitários contra Rosas e Oribe.'),
      (4, 35), (1, 25, False), 0.2, 0.3, (0.6, 0.5, 0.4, 0.5), prestige=5, stability=-15),
    S('PGY', 'Paraguai', 'paraguaio', '#5a9a3a', 'minor', 'dictatorship', 'reactionary', 'guarani', 'catholic', 'PROV_ASUNCION',
      R('José Gaspar Rodríguez de Francia', 'Ditador Supremo', '1766-01', ['paranoid', 'authoritarian', 'scholar'], 'O "Doutor Francia", ditador perpétuo há um quarto de século, que fechou o Paraguai ao mundo; velho e doente.', diesAround='1840-09'),
      (8, 40), (0, 0, False), 0.2, 0.3, (0.5, 0.5, 0.2, 0.5), prestige=5, stability=20, flags={'isolated': 0}),
    S('BRA', 'Império do Brasil', 'brasileiro', '#3aa04a', 'secondary', 'constitutional_monarchy', 'conservative', 'brazilian', 'catholic', 'PROV_RIO',
      R('Pedro II', 'Imperador do Brasil', '1825-12', ['scholar', 'just', 'cautious'], 'Menino-imperador de quatorze anos, culto e tímido, que a maioridade antecipada de 1840 põe no trono para acabar com as revoltas da Regência.'),
      (20, 40), (25, 45, False), 0.1, 3, (0.6, 0.6, 0.6, 0.6), accepted=['afro_brazilian'], prestige=20, stability=-10,
      notes='Farroupilha no Sul, Balaiada no Maranhão: a Regência em crise.'),
    S('HAI', 'Haiti', 'haitiano', '#3a4aa0', 'minor', 'republic', 'conservative', 'haitian', 'catholic', 'PROV_PORT_AU_PRINCE',
      R('Jean-Pierre Boyer', 'Presidente do Haiti', '1776-02', ['authoritarian', 'stubborn'], 'Presidente vitalício que unificou a ilha e pagou à França a indenização da independência; cada vez mais contestado.'),
      (15, 30), (2, 20, False), 0.05, 0.3, (0.4, 0.5, 0.3, 0.4), prestige=5, stability=-15, debtMonths=24),
    S('HAW', 'Reino do Havaí', 'havaiano', '#3ab0a0', 'minor', 'constitutional_monarchy', 'conservative', 'hawaiian', 'protestant', 'PROV_HONOLULU',
      R('Kamehameha III', 'Rei do Havaí', '1814-03', ['pragmatic', 'reformer'], 'Rei que acaba de dar ao Havaí a sua primeira constituição (1840) para afirmar a soberania diante das potências.'),
      (2, 25), (1, 20, False), 0.3, 0.1, (0.4, 0.3, 0.4, 0.5), prestige=3, stability=20, playable=True),
    S('HBC', 'Companhia da Baía de Hudson', 'da Companhia de Hudson', '#8a6a4a', 'minor', 'confederation', 'conservative', 'english', 'protestant', 'PROV_FORT_GARRY',
      R('George Simpson', 'Governador da Companhia', '1792-01', ['shrewd', 'industrialist'], 'O "Pequeno Imperador" das peles, que governa a Terra de Rupert de canoa, contando castores e ordenados.'),
      (1, 30), (2, 30, False), 0.3, 0.2, (0.7, 0.5, 0.6, 0.6), overlord='GBR', autonomy='company', prestige=3, stability=20, playable=False),
    S('COM', 'Comanchería', 'comanche', '#b0703a', 'minor', 'confederation', 'conservative', 'comanche', 'animist', 'PROV_COMANCHERIA',
      R('Buffalo Hump', 'Chefe de guerra comanche', '1800-01', ['warlike', 'proud'], 'Chefe penateka que, depois do massacre da Casa do Conselho em San Antonio (1840), jura vingança contra os texanos.'),
      (6, 40), (0, 0, False), 0.0, 0, (0.3, 0.5, 0.0, 0.2), prestige=5, stability=0, playable=False, flags={'tribal': True}),
    S('LAK', 'Nação Lakota', 'lakota', '#9a5a3a', 'minor', 'confederation', 'conservative', 'lakota', 'animist', 'PROV_PAHA_SAPA',
      R('Cavalo Ruivo', 'Chefe lakota', '1810-01', ['warlike', 'cautious'], 'Chefe das sete fogueiras dos lakotas, senhores das Grandes Planícies do norte e da caça ao bisão.'),
      (8, 40), (0, 0, False), 0.0, 0, (0.3, 0.5, 0.0, 0.2), prestige=5, stability=10, playable=False, flags={'tribal': True}),
    S('MAP', 'Araucanía', 'mapuche', '#7a3a2a', 'minor', 'confederation', 'conservative', 'mapuche', 'animist', 'PROV_ARAUCANIA',
      R('Mañil', 'Lonco mapuche', '1780-01', ['proud', 'warlike'], 'Grande lonco dos huilliches, que mantém a fronteira do Biobío contra o Chile como seus antepassados contra a Espanha.'),
      (5, 40), (0, 0, False), 0.0, 0, (0.3, 0.5, 0.0, 0.2), prestige=5, stability=10, playable=False, flags={'tribal': True}),
    # ---------------- Africa
    S('ETH', 'Etiópia', 'etíope', '#a06a3a', 'minor', 'absolute_monarchy', 'conservative', 'amhara', 'coptic', 'PROV_GONDAR',
      R('Ras Ali II', 'Ras de Begemder, regente de Gondar', '1820-01', ['ambitious', 'pious'], 'Senhor da guerra oromo-cristão, verdadeiro poder atrás dos imperadores fantoches da Era dos Príncipes.'),
      (40, 30), (0, 0, False), 0.05, 0.3, (0.3, 0.4, 0.0, 0.3), accepted=['oromo'], prestige=10, stability=-30),
    S('SOK', 'Califado de Socoto', 'socoto', '#a08a4a', 'minor', 'theocracy', 'clerical', 'fulani', 'sunni', 'PROV_SOKOTO',
      R('Abu Bakr Atiku', 'Califa de Socoto', '1782-01', ['pious', 'cautious'], 'Filho de Usman dan Fodio, governa o maior Estado da África Ocidental, uma federação de emirados hauçás sob comando fula.'),
      (40, 35), (0, 0, False), 0.1, 0.5, (0.3, 0.4, 0.0, 0.4), accepted=['hausa'], prestige=12, stability=10),
    S('KBO', 'Bornu', 'bornuano', '#8a6a5a', 'minor', 'absolute_monarchy', 'conservative', 'kanuri', 'sunni', 'PROV_KUKAWA',
      R('Umar ibn Muhammad al-Amin', 'Xeque de Bornu', '1810-01', ['pious'], 'Xeque al-Kanemi, herdeiro do homem que salvou Bornu dos fulas, à frente de uma corte de mercadores do Saara.'),
      (15, 35), (0, 0, False), 0.05, 0.2, (0.3, 0.4, 0.0, 0.3), prestige=6, stability=5),
    S('ASH', 'Axânti', 'axânti', '#c08a2a', 'minor', 'absolute_monarchy', 'conservative', 'akan', 'animist', 'PROV_KUMASI',
      R('Kwaku Dua I', 'Asantehene', '1797-01', ['shrewd', 'pacifist'], 'Rei do Trono de Ouro, que prefere o comércio do ouro e da cola à guerra com os britânicos da costa.'),
      (25, 40), (0, 0, False), 0.05, 0.3, (0.3, 0.4, 0.0, 0.4), prestige=10, stability=20),
    S('DAH', 'Daomé', 'daomeano', '#9a4a4a', 'minor', 'absolute_monarchy', 'conservative', 'fon', 'animist', 'PROV_ABOMEY',
      R('Guezo', 'Rei do Daomé', '1797-01', ['warlike', 'shrewd'], 'Rei que libertou o Daomé do tributo de Oió; enriquece com o tráfico de escravos e comanda as temidas amazonas.'),
      (12, 45), (0, 0, False), 0.05, 0.2, (0.3, 0.4, 0.0, 0.3), prestige=6, stability=20),
    S('ZUL', 'Reino Zulu', 'zulu', '#5a3a2a', 'minor', 'absolute_monarchy', 'conservative', 'zulu', 'animist', 'PROV_ULUNDI',
      R('Mpande', 'Rei dos zulus', '1798-01', ['cautious', 'pragmatic'], 'Meio-irmão de Shaka e Dingane, que acaba de tomar o trono com a ajuda dos bôeres de Natália.'),
      (30, 45), (0, 0, False), 0.0, 0.1, (0.2, 0.4, 0.0, 0.3), accepted=['ndebele'], prestige=8, stability=0),
    S('MER', 'Madagascar', 'malgaxe', '#8a3a6a', 'minor', 'absolute_monarchy', 'reactionary', 'malagasy', 'animist', 'PROV_ANTANANARIVO',
      R('Ranavalona I', 'Rainha de Madagascar', '1778-01', ['paranoid', 'cruel', 'proud'], 'Rainha merina que expulsou os missionários e fechou a ilha aos europeus; persegue os cristãos.'),
      (20, 35), (0, 0, False), 0.05, 0.3, (0.3, 0.4, 0.1, 0.4), prestige=8, stability=10, flags={'isolated': 0}),
    S('OMA', 'Mascate e Omã', 'omani', '#9a3a3a', 'minor', 'absolute_monarchy', 'conservative', 'arab', 'sunni', 'PROV_MUSCAT',
      R('Said bin Sultan', 'Sultão de Mascate e Omã', '1791-06', ['shrewd', 'ambitious'], 'Sultão que transferiu a corte para Zanzibar em 1840; senhor do cravo, do marfim e da costa suaíli.'),
      (8, 35), (15, 40, False), 0.1, 0.4, (0.4, 0.4, 0.4, 0.4), accepted=['swahili'], prestige=10, stability=20),
    S('LBR', 'Libéria', 'liberiano', '#6a5aa0', 'minor', 'republic', 'liberal', 'afro_american', 'protestant', 'PROV_MONROVIA',
      R('Thomas Buchanan', 'Governador da Libéria', '1808-01', ['honest'], 'Governador da colônia de libertos da Sociedade Americana de Colonização, à espera da independência.'),
      (1, 25), (0, 0, False), 0.3, 0.1, (0.4, 0.3, 0.2, 0.4), prestige=2, stability=10),
    S('TUA', 'Confederação Tuaregue', 'tuaregue', '#c0b08a', 'minor', 'confederation', 'conservative', 'tuareg', 'sunni', 'PROV_HOGGAR',
      R('Ahitaghel', 'Amenokal do Hoggar', '1800-01', ['proud', 'warlike'], 'Amenokal dos kel ahaggar, senhores das caravanas do Saara central.'),
      (5, 40), (0, 0, False), 0.05, 0, (0.2, 0.4, 0.0, 0.2), prestige=4, stability=10, playable=False, flags={'tribal': True}),
    S('SOM', 'Clãs Somalis', 'somali', '#c0a060', 'minor', 'confederation', 'conservative', 'somali', 'sunni', 'PROV_MOGADISHU',
      R('Sultão de Geledi', 'Sultão de Geledi', '1790-01', ['proud'], 'O mais poderoso dos sultões somalis, senhor do baixo Shebelle e dos mercados de Mogadíscio.'),
      (8, 35), (2, 20, False), 0.05, 0.1, (0.2, 0.3, 0.1, 0.2), prestige=4, stability=0, playable=False, flags={'tribal': True}),
    S('NDE', 'Matabelelândia', 'ndebele', '#4a3a2a', 'minor', 'absolute_monarchy', 'conservative', 'ndebele', 'animist', 'PROV_BULAWAYO',
      R('Mzilikazi', 'Rei dos ndebeles', '1790-01', ['warlike', 'authoritarian'], 'Antigo general de Shaka que levou o seu povo ao norte do Limpopo, fugindo dos bôeres, e fundou um reino guerreiro.'),
      (15, 45), (0, 0, False), 0.0, 0, (0.2, 0.4, 0.0, 0.2), accepted=['shona'], prestige=5, stability=10, playable=False, flags={'tribal': True}),
    # ---------------- Asia
    S('CHN', 'Império Qing', 'chinês', '#c0392b', 'secondary', 'absolute_monarchy', 'conservative', 'han', 'confucian', 'PROV_BEIJING',
      R('Daoguang', 'Imperador da China', '1782-09', ['stubborn', 'proud', 'cautious'], 'Imperador frugal e escrupuloso que mandou Lin Zexu destruir o ópio de Cantão; não imagina o que as canhoneiras britânicas podem fazer.'),
      (800, 25), (40, 15, False), 0.2, 30, (0.6, 0.45, 0.3, 0.7), accepted=['manchu', 'mongol', 'tibetan', 'uyghur'], prestige=40, stability=0,
      flags={'isolated': 0}, notes='Guerra do Ópio em gestação; o Cantão é o único porto aberto.'),
    S('JAP', 'Japão', 'japonês', '#e05a5a', 'minor', 'absolute_monarchy', 'reactionary', 'japanese', 'shinto', 'PROV_EDO',
      R('Tokugawa Ieyoshi', 'Xógum', '1793-06', ['cautious', 'stubborn'], 'Décimo segundo xógum, que governa do castelo de Edo um país fechado há dois séculos, sob a sombra do pai ainda vivo.'),
      (150, 35), (10, 20, False), 0.4, 6, (0.6, 0.5, 0.3, 0.8), prestige=15, stability=20, flags={'isolated': 0}),
    S('KOR', 'Joseon', 'coreano', '#5a8ae0', 'minor', 'absolute_monarchy', 'reactionary', 'korean', 'confucian', 'PROV_HANSEONG',
      R('Heonjong', 'Rei de Joseon', '1827-09', ['gullible'], 'Rei-menino sob a regência dos clãs consortes; o reino eremita persegue os católicos.'),
      (40, 25), (6, 15, False), 0.3, 1.5, (0.5, 0.4, 0.3, 0.6), prestige=8, stability=0, flags={'isolated': 0}),
    S('VNM', 'Đại Nam', 'vietnamita', '#e0a03a', 'minor', 'absolute_monarchy', 'reactionary', 'vietnamese', 'mahayana', 'PROV_HUE',
      R('Minh Mạng', 'Imperador do Đại Nam', '1791-05', ['authoritarian', 'scholar', 'pious'], 'Imperador confuciano rigoroso, que ocupa o Camboja e persegue os missionários católicos.', diesAround='1841-01'),
      (60, 35), (20, 25, False), 0.2, 2, (0.5, 0.5, 0.4, 0.6), accepted=['khmer'], prestige=12, stability=10),
    S('SIA', 'Sião', 'siamês', '#3a7ae0', 'minor', 'absolute_monarchy', 'conservative', 'thai', 'theravada', 'PROV_BANGKOK',
      R('Rama III', 'Rei do Sião', '1788-03', ['shrewd', 'pious'], 'Nangklao, rei comerciante que assinou o tratado Burney com os britânicos e disputa o Camboja com o Vietnã.'),
      (40, 35), (15, 25, False), 0.2, 1.5, (0.5, 0.5, 0.4, 0.5), accepted=['lao', 'malay'], prestige=12, stability=20),
    S('BUR', 'Birmânia', 'birmanês', '#7a3ae0', 'minor', 'absolute_monarchy', 'reactionary', 'burmese', 'theravada', 'PROV_AVA',
      R('Tharrawaddy', 'Rei da Birmânia', '1787-01', ['proud', 'paranoid'], 'Rei que derrubou o irmão e repudia o tratado de Yandabo; humilhado pela perda do Arracão e do Tenasserim.'),
      (40, 35), (4, 20, False), 0.3, 1, (0.5, 0.5, 0.3, 0.5), prestige=8, stability=0),
    S('NEP', 'Nepal', 'nepalês', '#a03a3a', 'minor', 'absolute_monarchy', 'conservative', 'nepali', 'hindu', 'PROV_KATHMANDU',
      R('Rajendra Bikram Shah', 'Rei do Nepal', '1813-12', ['gullible', 'cautious'], 'Rei hesitante entre facções da corte, que saúda os britânicos e ao mesmo tempo os teme.'),
      (25, 45), (0, 0, False), 0.1, 0.3, (0.4, 0.5, 0.0, 0.4), prestige=6, stability=-10),
    S('SIK', 'Império Sikh', 'sikh', '#4a8ad0', 'minor', 'absolute_monarchy', 'conservative', 'punjabi', 'sikh', 'PROV_LAHORE',
      R('Kharak Singh', 'Marajá do Panjabe', '1801-01', ['gullible', 'sickly'], 'Filho de Ranjit Singh, que herdou o império do pai e não o seu gênio; o filho Nau Nihal governa por ele.', diesAround='1840-11'),
      (80, 50), (0, 0, False), 0.1, 2, (0.5, 0.6, 0.0, 0.5), accepted=['pashtun'], prestige=15, stability=-10,
      notes='O khalsa de Ranjit Singh, treinado por oficiais europeus, é o melhor exército da Índia.'),
    S('SND', 'Sinde', 'sindi', '#4aa0b0', 'minor', 'absolute_monarchy', 'conservative', 'sindhi', 'sunni', 'PROV_HYDERABAD_SINDH',
      R('Mir Nur Muhammad Talpur', 'Emir do Sinde', '1800-01', ['cautious'], 'Um dos emires talpur que repartem o Sinde e assistem, impotentes, ao vaivém das tropas britânicas a caminho do Afeganistão.'),
      (15, 30), (0, 0, False), 0.05, 0.4, (0.4, 0.4, 0.1, 0.4), prestige=4, stability=0),
    S('AFG', 'Afeganistão', 'afegão', '#7a8a4a', 'minor', 'absolute_monarchy', 'conservative', 'pashtun', 'sunni', 'PROV_KABUL',
      R('Xá Shuja', 'Emir do Afeganistão', '1785-11', ['gullible', 'proud'], 'Rei restaurado pelas baionetas britânicas em 1839, odiado como fantoche; Dost Mohammad espera a sua hora.'),
      (30, 35), (0, 0, False), 0.05, 0.3, (0.3, 0.4, 0.0, 0.3), accepted=['tajik', 'baloch'], prestige=8, stability=-40, sphereOf='GBR', influence={'GBR': 65, 'RUS': 20}),
    S('BUK', 'Emirado de Bucara', 'bucarano', '#4a9a8a', 'minor', 'theocracy', 'reactionary', 'uzbek', 'sunni', 'PROV_BUKHARA',
      R('Nasrullah Khan', 'Emir de Bucara', '1806-01', ['cruel', 'paranoid'], 'O "Emir carniceiro", que mantém presos dois oficiais britânicos e desconfia de todos.'),
      (25, 30), (0, 0, False), 0.05, 0.4, (0.3, 0.4, 0.0, 0.3), accepted=['tajik'], prestige=6, stability=0),
    S('KHI', 'Canato de Quiva', 'quivano', '#6a9a6a', 'minor', 'absolute_monarchy', 'conservative', 'uzbek', 'sunni', 'PROV_KHIVA',
      R('Allah Quli Khan', 'Cã de Quiva', '1794-01', ['shrewd'], 'Cã que acaba de repelir a expedição invernal de Perovski (1839–40) e liberta escravos russos para acalmar o tsar.'),
      (15, 30), (0, 0, False), 0.05, 0.2, (0.3, 0.4, 0.0, 0.3), accepted=['turkmen'], prestige=4, stability=10),
    S('KOK', 'Canato de Kokand', 'kokandi', '#5a7a9a', 'minor', 'absolute_monarchy', 'conservative', 'uzbek', 'sunni', 'PROV_KOKAND',
      R('Madali Khan', 'Cã de Kokand', '1808-01', ['ambitious', 'cruel'], 'Cã que expandiu Kokand até as estepes cazaques; Bucara o odeia.'),
      (20, 30), (0, 0, False), 0.05, 0.3, (0.3, 0.4, 0.0, 0.3), accepted=['kyrgyz', 'kazakh'], prestige=5, stability=0),
    S('NJD', 'Emirado de Négede', 'saudita', '#5a8a3a', 'minor', 'theocracy', 'clerical', 'arab', 'sunni', 'PROV_RIYADH',
      R('Khalid bin Saud', 'Emir de Négede', '1811-01', ['gullible', 'pious'], 'Príncipe saudita posto em Riad pelos egípcios de Muhammad Ali; Faisal, no exílio, aguarda.'),
      (8, 35), (0, 0, False), 0.05, 0.1, (0.2, 0.4, 0.0, 0.3), prestige=4, stability=-10),
    S('YEM', 'Iêmen', 'iemenita', '#7a5a3a', 'minor', 'theocracy', 'clerical', 'arab', 'shia', 'PROV_SANAA',
      R('Imame an-Nasir Abdallah', 'Imame do Iêmen', '1810-01', ['pious', 'proud'], 'Imame zaidita das montanhas, cercado por tribos rebeldes e pelos egípcios na Tihama.'),
      (10, 30), (1, 15, False), 0.05, 0.2, (0.3, 0.4, 0.1, 0.3), prestige=3, stability=-20),
    S('ACE', 'Sultanato de Achém', 'achém', '#3a7a5a', 'minor', 'absolute_monarchy', 'clerical', 'malay', 'sunni', 'PROV_ACEH',
      R('Alauddin Ibrahim Mansur Syah', 'Sultão de Achém', '1805-01', ['pious', 'shrewd'], 'Sultão do pimentão e do comércio com Penang, zeloso da independência diante dos holandeses.'),
      (10, 30), (6, 25, False), 0.1, 0.2, (0.3, 0.4, 0.3, 0.3), prestige=4, stability=10),
    S('BRN', 'Sultanato de Brunei', 'bruneano', '#c0a03a', 'minor', 'absolute_monarchy', 'conservative', 'malay', 'sunni', 'PROV_BRUNEI',
      R('Omar Ali Saifuddin II', 'Sultão de Brunei', '1799-01', ['gullible'], 'Sultão de um reino que já dominou Bornéu inteiro; o Sarawak se agita e um certo James Brooke chega.'),
      (4, 25), (4, 20, False), 0.05, 0.1, (0.3, 0.3, 0.3, 0.3), accepted=['dayak'], prestige=3, stability=-10),
    S('MAL', 'Sultanatos Malaios', 'malaio', '#3aa07a', 'minor', 'confederation', 'conservative', 'malay', 'sunni', 'PROV_JOHOR',
      R('Sultão Ali de Johor', 'Sultão de Johor', '1824-01', ['gullible'], 'Herdeiro de um sultanato desmembrado, à sombra de Singapura e do temenggong.'),
      (6, 25), (3, 20, False), 0.1, 0.1, (0.3, 0.3, 0.3, 0.3), prestige=3, stability=0),
    # India: dependencies of the United Kingdom (docs/11 § 9.4, D13)
    S('EIC', 'Companhia das Índias Orientais', 'da Companhia', '#c84b3a', 'secondary', 'confederation', 'conservative', 'bengali', 'hindu', 'PROV_CALCUTTA',
      R('Lord Auckland', 'Governador-geral da Índia', '1784-08', ['cautious', 'gullible'], 'George Eden, governador-geral que meteu a Companhia na aventura afegã; administrador cortês e pouco decidido.'),
      (200, 50), (30, 50, False), 0.08, 8, (0.8, 0.8, 0.8, 0.8), accepted=['hindustani', 'marathi', 'tamil', 'telugu', 'oriya', 'assamese', 'kannada', 'malayali', 'gujarati'],
      overlord='GBR', autonomy='company', prestige=25, stability=10, playable=False,
      notes='Bengala, Madras, Bombaim e o Doab; exército de sipaios; expande dentro da Índia por conta própria.'),
    S('HYD', 'Hyderabad', 'hyderabadi', '#8a5a9a', 'minor', 'absolute_monarchy', 'conservative', 'telugu', 'hindu', 'PROV_HYDERABAD_DECCAN',
      R('Nasir-ud-Daula', 'Nizam de Hyderabad', '1794-04', ['gullible'], 'Asaf Jah IV, nizam do maior principado da Índia, endividado com a Companhia e com o seu residente.'),
      (30, 30), (0, 0, False), 0.05, 1, (0.4, 0.4, 0.0, 0.4), accepted=['marathi', 'kannada'], overlord='GBR', autonomy='protected', prestige=8, stability=0),
    S('MYS', 'Mysore', 'mysorense', '#7a4aa0', 'minor', 'absolute_monarchy', 'conservative', 'kannada', 'hindu', 'PROV_MYSORE',
      R('Krishnaraja Wadiyar III', 'Marajá de Mysore', '1794-07', ['scholar', 'pious'], 'Marajá letrado e patrono das artes, afastado da administração pela Companhia desde 1831.'),
      (8, 30), (0, 0, False), 0.08, 0.5, (0.4, 0.4, 0.0, 0.4), overlord='GBR', autonomy='protected', prestige=5, stability=0),
    S('TRA', 'Travancore', 'travancoriano', '#3a8a6a', 'minor', 'absolute_monarchy', 'conservative', 'malayali', 'hindu', 'PROV_TRIVANDRUM',
      R('Swathi Thirunal', 'Marajá de Travancore', '1813-04', ['scholar', 'reformer'], 'Marajá músico e poeta, que fundou escolas e um observatório em Trivandrum.'),
      (6, 30), (0, 0, False), 0.2, 0.4, (0.4, 0.4, 0.2, 0.5), overlord='GBR', autonomy='protected', prestige=5, stability=20),
    S('OUD', 'Oudh', 'oudhense', '#c0703a', 'minor', 'absolute_monarchy', 'conservative', 'hindustani', 'shia', 'PROV_LUCKNOW',
      R('Muhammad Ali Shah', 'Nababo-rei de Oudh', '1777-01', ['pious'], 'Rei de Lucknow, das mesquitas e dos poetas, sob o olhar cobiçoso da Companhia.'),
      (25, 30), (0, 0, False), 0.05, 1, (0.4, 0.4, 0.0, 0.4), overlord='GBR', autonomy='protected', prestige=6, stability=-10),
    S('GWA', 'Gwalior', 'gwaliorense', '#b06a5a', 'minor', 'absolute_monarchy', 'conservative', 'marathi', 'hindu', 'PROV_GWALIOR',
      R('Jayajirao Scindia', 'Marajá de Gwalior', '1835-01', ['gullible'], 'Marajá menino da casa Scindia, sob uma regência de cortesãos e generais rivais.'),
      (20, 35), (0, 0, False), 0.05, 0.5, (0.4, 0.4, 0.0, 0.4), accepted=['hindustani'], overlord='GBR', autonomy='protected', prestige=5, stability=-20),
    S('IDR', 'Indore', 'indorense', '#a07a5a', 'minor', 'absolute_monarchy', 'conservative', 'marathi', 'hindu', 'PROV_INDORE',
      R('Hari Rao Holkar', 'Marajá de Indore', '1795-01', ['sickly'], 'Marajá da casa Holkar, libertado da prisão para reinar, sem filhos e doente.'),
      (12, 30), (0, 0, False), 0.05, 0.3, (0.4, 0.4, 0.0, 0.4), overlord='GBR', autonomy='protected', prestige=4, stability=-10),
    S('BAR', 'Baroda', 'barodense', '#c0a04a', 'minor', 'absolute_monarchy', 'conservative', 'gujarati', 'hindu', 'PROV_BARODA',
      R('Sayajirao Gaekwad II', 'Marajá de Baroda', '1800-01', ['shrewd'], 'Marajá gaekwad, senhor de um Guzerate de comerciantes e algodão.'),
      (10, 30), (0, 0, False), 0.08, 0.6, (0.4, 0.4, 0.1, 0.4), overlord='GBR', autonomy='protected', prestige=5, stability=10),
    S('RAJ', 'Rajputana', 'rajput', '#c07a5a', 'minor', 'confederation', 'conservative', 'rajasthani', 'hindu', 'PROV_JAIPUR',
      R('Man Singh', 'Marajá de Marwar', '1783-01', ['proud', 'pious'], 'Velho marajá de Jodhpur, o mais altivo dos príncipes rajput, todos sob a proteção britânica.'),
      (25, 35), (0, 0, False), 0.05, 0.5, (0.4, 0.4, 0.0, 0.4), overlord='GBR', autonomy='protected', prestige=6, stability=0),
]

# capitals of the new states (stage3 CAPITALS), and the culture/religion of each native-lands pseudo-state
CAPITALS = {s['id']: s['capital'] for s in STATES}
NATIVE_CULTURE = {
    'XRU': ('kazakh', 'sunni'), 'XAR': ('arab', 'sunni'), 'XEG': ('nilotic', 'animist'), 'XMG': ('berber', 'sunni'), 'XCS': ('turkmen', 'sunni'),
    'XSB': ('siberian', 'animist'), 'XIN': ('assamese', 'animist'), 'XIC': ('lao', 'theravada'), 'XEI': ('dayak', 'animist'),
    'XCH': ('tibetan', 'mahayana'), 'XNA': ('north_american_native', 'animist'), 'XWE': ('north_american_native', 'animist'),
    'XCA': ('mesoamerican', 'animist'), 'XCB': ('afro_caribbean', 'animist'), 'XAN': ('mapuche', 'animist'), 'XBR': ('amazonian', 'animist'),
    'XPL': ('patagonian', 'animist'), 'XAW': ('mande', 'animist'), 'XAC': ('central_bantu', 'animist'), 'XAE': ('east_bantu', 'animist'),
    'XAS': ('khoisan', 'animist'), 'XAU': ('aboriginal', 'animist'), 'XPC': ('polynesian', 'animist'),
}

# ------------------------------------------------------------------ province defaults outside Europe
POP_1840 = {  # thousands, by modern country
    'USA': 17000, 'CAN': 1500, 'MEX': 7300, 'GTM': 700, 'SLV': 400, 'HND': 300, 'NIC': 250, 'CRI': 80, 'PAN': 120, 'BLZ': 10, 'COL': 1900,
    'VEN': 900, 'ECU': 600, 'PER': 1700, 'BOL': 1100, 'CHL': 1100, 'ARG': 900, 'URY': 100, 'PRY': 400, 'BRA': 6000, 'GUY': 100, 'SUR': 60,
    'FLK': 1, 'CUB': 1000, 'HTI': 600, 'DOM': 150, 'JAM': 380, 'PRI': 360, 'BHS': 30, 'TTO': 60, 'BRB': 100, 'GRL': 8,
    'NGA': 18000, 'ETH': 6000, 'COD': 10000, 'TZA': 4000, 'KEN': 2500, 'UGA': 2500, 'SDN': 5000, 'SDS': 1500, 'GHA': 2500, 'MDG': 2500,
    'ZAF': 1500, 'MOZ': 2500, 'AGO': 2500, 'CMR': 3000, 'CIV': 1500, 'BFA': 2000, 'MLI': 2500, 'NER': 2000, 'SEN': 1200, 'GIN': 1500,
    'TCD': 1500, 'SOM': 1000, 'SOL': 300, 'ZWE': 1000, 'ZMB': 1000, 'MWI': 1000, 'RWA': 1500, 'BDI': 1000, 'BEN': 1000, 'TGO': 700,
    'SLE': 600, 'LBR': 500, 'GAB': 300, 'COG': 600, 'CAF': 1000, 'NAM': 250, 'BWA': 150, 'LSO': 200, 'SWZ': 100, 'GMB': 150, 'GNB': 200,
    'MRT': 250, 'ERI': 400, 'DJI': 50, 'GNQ': 80, 'MUS': 150, 'COM': 60, 'STP': 15, 'CPV': 60, 'SAH': 50,
    'CHN': 410000, 'IND': 165000, 'PAK': 25000, 'BGD': 25000, 'LKA': 1300, 'NPL': 3000, 'BTN': 100, 'MMR': 4000, 'THA': 5000, 'LAO': 1000,
    'KHM': 1000, 'VNM': 7000, 'MYS': 400, 'SGP': 40, 'IDN': 13000, 'PHL': 3500, 'JPN': 31000, 'KOR': 6000, 'PRK': 3000, 'MNG': 600,
    'TWN': 2000, 'HKG': 10, 'MAC': 30, 'AFG': 4000, 'UZB': 3000, 'KAZ': 2000, 'TKM': 500, 'KGZ': 500, 'TJK': 600, 'SAU': 2500,
    'YEM': 2500, 'OMN': 400, 'ARE': 50, 'QAT': 10, 'BHR': 50, 'TLS': 300, 'BRN': 50,
    'AUS': 300, 'NZL': 100, 'PNG': 1000, 'FJI': 150, 'PYF': 40, 'NCL': 40, 'SLB': 100, 'VUT': 50, 'WSM': 40, 'TON': 20,
}
US_STATES_1840 = {  # census of 1840, thousands (Virginia includes West Virginia)
    'New York': 2428, 'Pennsylvania': 1724, 'Ohio': 1519, 'Virginia': 1014, 'West Virginia': 225, 'Tennessee': 829, 'Kentucky': 779,
    'North Carolina': 753, 'Georgia': 691, 'Massachusetts': 737, 'Indiana': 685, 'South Carolina': 594, 'Alabama': 590, 'Mississippi': 375,
    'Illinois': 476, 'Maine': 501, 'Maryland': 470, 'Louisiana': 352, 'Missouri': 383, 'New Jersey': 373, 'Connecticut': 310,
    'New Hampshire': 284, 'Vermont': 291, 'Michigan': 212, 'Arkansas': 97, 'Rhode Island': 108, 'Delaware': 78, 'Florida': 54,
    'Wisconsin': 30, 'Iowa': 43, 'District of Columbia': 43, 'Minnesota': 10, 'Texas': 70, 'California': 100, 'New Mexico': 60,
}
DEV = {  # development of a settled province, by modern country (Europe: 1..20)
    'USA': 7, 'CAN': 4, 'MEX': 4, 'CHN': 6, 'JPN': 7, 'KOR': 5, 'PRK': 4, 'IND': 5, 'PAK': 4, 'BGD': 5, 'VNM': 5, 'THA': 4, 'IDN': 3,
    'PHL': 4, 'BRA': 4, 'ARG': 4, 'CHL': 4, 'PER': 3, 'COL': 3, 'VEN': 3, 'CUB': 5, 'JAM': 5, 'HTI': 3, 'LKA': 4, 'MMR': 3, 'EGY': 6,
    'ZAF': 3, 'URY': 4, 'TWN': 4, 'MYS': 3, 'SGP': 5, 'AUS': 2, 'NZL': 2, 'ETH': 3, 'NGA': 3, 'GHA': 3, 'AFG': 3, 'UZB': 4,
}
DENSE = {'IND', 'PAK', 'BGD', 'LKA', 'NPL', 'JPN', 'KOR', 'PRK', 'TWN', 'VNM', 'PHL', 'THA', 'KHM'}
SPARSE_CHN = {'Xinjiang', 'Xizang', 'Inner Mongol', 'Qinghai', 'Gansu', 'Ningxia', 'Heilongjiang'}
SPARSE_BRA = {'Amazonas', 'Pará', 'Acre', 'Roraima', 'Rondônia', 'Mato Grosso', 'Amapá', 'Tocantins'}
DESERT_C = {'MLI', 'NER', 'TCD', 'MRT', 'SDN', 'ESH', 'SAH', 'YEM', 'OMN', 'MNG', 'TKM', 'UZB', 'AFG', 'GRL', 'NAM', 'BWA', 'SAU', 'ARE', 'QAT', 'KAZ'}
SPARSE_C = DESERT_C | {'AUS', 'CAN', 'BOL', 'PRY', 'GUY', 'SUR', 'CAF', 'COD', 'COG', 'GAB', 'AGO', 'ZMB', 'SSD', 'SOM', 'ETH', 'RUS'}


def density_tier(country, name, lon, lat):
    """'dense' | 'default' | 'sparse' (province sizes and population weight; docs/11 § 3 'tiered')"""
    if country == 'RUS' or lat > 60 or lat < -45:
        return 'sparse'
    if country == 'CHN':
        return 'sparse' if name in SPARSE_CHN else 'dense'
    if country == 'BRA':
        return 'sparse' if name in SPARSE_BRA else 'default'
    if country == 'USA':
        return 'dense' if lon > -95 else 'sparse'
    if country == 'ARG':
        return 'sparse' if lat < -38 else 'default'
    if country == 'IDN':
        return 'dense' if -9 < lat < -5.5 and 105 < lon < 115 else 'default'
    if country in SPARSE_C:
        return 'sparse'
    if country in DENSE:
        return 'dense'
    return 'default'


def terrain(country, name, lon, lat, tier):
    if (15 < lat < 32 and -17 < lon < 35) or (15 < lat < 30 and 35 < lon < 56) or (38 < lat < 46 and 95 < lon < 112) \
            or (36 < lat < 42 and 77 < lon < 90) or (-28 < lat < -18 and 18 < lon < 25) or (-30 < lat < -20 and 120 < lon < 140) \
            or (-27 < lat < -18 and -71 < lon < -68) or (31 < lat < 37 and -117 < lon < -108) or (37 < lat < 46 and 52 < lon < 66):
        return 'desert'
    if (28 < lat < 36 and 78 < lon < 100) or (-35 < lat < 5 and -78 < lon < -66 and country in ('PER', 'BOL', 'CHL', 'ECU', 'COL', 'ARG')) \
            or (country in ('NPL', 'BTN', 'AFG', 'TJK', 'KGZ')) or (36 < lat < 49 and -116 < lon < -105) or (name in ('Xizang', 'Qinghai', 'Yunnan', 'Sichuan', 'Guizhou')):
        return 'mountains'
    if (-10 < lat < 5 and -75 < lon < -50) or (-8 < lat < 5 and 10 < lon < 30) or (lat > 55 and country in ('RUS', 'CAN')) or (country in ('PNG', 'GAB', 'COG')):
        return 'forest'
    if country in ('JPN', 'KOR', 'PRK', 'TWN', 'VNM', 'LAO', 'MMR', 'ETH', 'ERI', 'MDG', 'ZWE', 'LSO', 'NZL'):
        return 'hills'
    return 'plains'


# culture and religion shares by (country, admin unit, position): the dominant people of 1840
IND_CULT = {'Uttar Pradesh': 'hindustani', 'Bihar': 'hindustani', 'Madhya Pradesh': 'hindustani', 'Delhi': 'hindustani', 'Haryana': 'hindustani',
            'Uttarakhand': 'hindustani', 'Rajasthan': 'rajasthani', 'West Bengal': 'bengali', 'Tripura': 'bengali', 'Maharashtra': 'marathi',
            'Gujarat': 'gujarati', 'Dadra and Nagar Haveli and Daman and Diu': 'gujarati', 'Goa': 'marathi', 'Punjab': 'punjabi', 'Chandigarh': 'punjabi',
            'Himachal Pradesh': 'punjabi', 'Jammu and Kashmir': 'punjabi', 'Ladakh': 'tibetan', 'Tamil Nadu': 'tamil', 'Puducherry': 'tamil',
            'Andhra Pradesh': 'telugu', 'Telangana': 'telugu', 'Karnataka': 'kannada', 'Kerala': 'malayali', 'Odisha': 'oriya',
            'Jharkhand': 'hindustani', 'Chhattisgarh': 'hindustani', 'Assam': 'assamese', 'Meghalaya': 'assamese', 'Manipur': 'assamese',
            'Arunachal Pradesh': 'assamese', 'Nagaland': 'assamese', 'Mizoram': 'assamese', 'Sikkim': 'nepali', 'Andaman and Nicobar': 'bengali', 'Lakshadweep': 'malayali'}
SOUTH_US = {'Virginia', 'North Carolina', 'South Carolina', 'Georgia', 'Alabama', 'Mississippi', 'Louisiana', 'Tennessee', 'Kentucky', 'Arkansas', 'Florida', 'Maryland', 'Missouri', 'Texas'}


def people(country, name, lon, lat, owner):
    """(cultures, religions) as 'id:share;…' strings, or ('', '') to let the owner's defaults apply"""
    c = country
    if owner.startswith('X'):
        if c == 'NZL':
            return 'maori:1', 'animist:1'
        cu, re_ = NATIVE_CULTURE.get(owner, ('north_american_native', 'animist'))
        return f'{cu}:1', f'{re_}:1'
    if c == 'USA':
        if owner == 'LAK':
            return 'lakota:1', 'animist:1'
        if owner == 'COM':
            return 'comanche:1', 'animist:1'
        if owner == 'MEX':
            return 'mexican:0.4;north_american_native:0.6', 'catholic:0.5;animist:0.5'
        if owner == 'RUS':
            return 'inuit:0.8;russian:0.2', 'animist:0.8;orthodox:0.2'
        if owner == 'HAW':
            return 'hawaiian:1', 'protestant:0.6;animist:0.4'
        if name in SOUTH_US:
            return 'yankee:0.65;afro_american:0.35', ('catholic:0.6;protestant:0.4' if name == 'Louisiana' else 'protestant:1')
        return 'yankee:1', 'protestant:0.85;catholic:0.15'
    if c == 'CAN':
        if name == 'Québec':
            return 'french_canadian:0.85;english:0.15', 'catholic:0.85;protestant:0.15'
        if owner == 'GBR':
            return 'english:0.7;scottish:0.3', 'protestant:0.8;catholic:0.2'
        return 'north_american_native:0.8;inuit:0.2', 'animist:1'
    if c == 'GRL':
        return 'inuit:1', 'protestant:0.6;animist:0.4'
    if c == 'MEX':
        return 'mexican:0.6;mesoamerican:0.4', 'catholic:1'
    if c in ('GTM', 'SLV', 'HND', 'NIC', 'CRI'):
        return 'central_american:0.6;mesoamerican:0.4', 'catholic:1'
    if c == 'BLZ':
        return 'afro_caribbean:0.6;mesoamerican:0.4', 'protestant:0.5;catholic:0.5'
    if c in ('COL', 'PAN'):
        return 'colombian:1', 'catholic:1'
    if c == 'VEN':
        return 'venezuelan:1', 'catholic:1'
    if c in ('ECU', 'PER', 'BOL'):
        return 'quechua:0.6;andean_creole:0.4', 'catholic:1'
    if c == 'CHL':
        return ('mapuche:1', 'animist:1') if owner != 'CHL' else ('chilean:1', 'catholic:1')
    if c in ('ARG', 'URY', 'FLK'):
        if owner == 'MAP':
            return 'mapuche:1', 'animist:1'
        return ('platine:1', 'catholic:1') if owner not in ('GBR',) else ('english:1', 'protestant:1')
    if c == 'PRY':
        return 'guarani:0.7;platine:0.3', 'catholic:1'
    if c == 'BRA':
        if name in SPARSE_BRA:
            return 'amazonian:0.7;brazilian:0.3', 'animist:0.6;catholic:0.4'
        return 'brazilian:0.6;afro_brazilian:0.4', 'catholic:1'
    if c in ('GUY', 'SUR'):
        return 'afro_caribbean:0.8;amazonian:0.2', 'protestant:0.6;animist:0.4'
    if c in ('HTI', 'DOM'):
        return ('haitian:1', 'catholic:1') if c == 'HTI' else ('spanish:0.6;haitian:0.4', 'catholic:1')
    if c in ('CUB', 'PRI', 'USG'):
        return 'spanish:0.55;afro_caribbean:0.45', 'catholic:1'
    if owner in ('GBR', 'NLD', 'DEN', 'SWE', 'FRA') and lon < -50 and lat > 0:
        return 'afro_caribbean:0.85;english:0.15', 'protestant:0.7;catholic:0.3'
    # Africa
    if c == 'NGA':
        if lat > 9.5:
            return ('kanuri:1', 'sunni:1') if owner == 'KBO' else ('hausa:0.6;fulani:0.4', 'sunni:1')
        return ('yoruba:1', 'animist:0.7;sunni:0.3') if lon < 6.0 else ('igbo:1', 'animist:1')
    if c == 'GHA':
        return 'akan:1', 'animist:1'
    if c in ('BEN', 'TGO'):
        return 'fon:1', 'animist:1'
    if c in ('CIV', 'LBR'):
        return ('afro_american:1', 'protestant:1') if owner == 'LBR' and lon < -10.4 else ('akan:0.5;mande:0.5', 'animist:1')
    if c in ('SEN', 'GMB'):
        return 'wolof:1', 'sunni:0.8;animist:0.2'
    if c in ('GIN', 'GNB', 'SLE', 'MLI'):
        return 'mande:0.7;fulani:0.3', 'sunni:0.6;animist:0.4'
    if c == 'BFA':
        return 'mossi:1', 'animist:1'
    if c == 'NER':
        return ('tuareg:1', 'sunni:1') if lat > 16 else ('hausa:1', 'sunni:1')
    if c == 'MRT' or c in ('SAH', 'ESH'):
        return 'arab:0.6;berber:0.4', 'sunni:1'
    if c == 'TCD':
        return ('arab:0.6;kanuri:0.4', 'sunni:1') if lat > 11 else ('central_bantu:1', 'animist:1')
    if c in ('CMR', 'CAF', 'GAB', 'GNQ', 'COG', 'STP'):
        return 'central_bantu:1', 'animist:1'
    if c in ('COD', 'AGO'):
        return ('kongo:1', 'animist:0.8;catholic:0.2') if lat > -9 and lon < 17 else ('central_bantu:1', 'animist:1')
    if c in ('ETH', 'ERI'):
        return ('amhara:1', 'coptic:1') if name in ('Tigray', 'Amhara', 'Addis Ababa') or c == 'ERI' else ('oromo:1', 'animist:0.5;sunni:0.5')
    if c in ('SOM', 'SOL', 'DJI'):
        return 'somali:1', 'sunni:1'
    if c in ('KEN', 'TZA'):
        return ('swahili:1', 'sunni:1') if owner == 'OMA' else ('east_bantu:1', 'animist:1')
    if c in ('UGA', 'RWA', 'BDI', 'MWI', 'ZMB'):
        return 'east_bantu:1', 'animist:1'
    if c == 'SDS':
        return 'nilotic:1', 'animist:1'
    if c == 'SDN':
        return ('arab:0.7;nubian:0.3', 'sunni:1') if lat > 12 else ('nilotic:1', 'animist:1')
    if c == 'ZAF':
        if name in ('Western Cape', 'Northern Cape'):
            return 'afrikaner:0.4;khoisan:0.4;english:0.2', 'protestant:0.7;animist:0.3'
        if name == 'Eastern Cape':
            return 'xhosa:0.8;afrikaner:0.1;english:0.1', 'animist:0.8;protestant:0.2'
        if name == 'KwaZulu-Natal':
            return 'zulu:1', 'animist:1'
        return 'sotho:0.6;tswana:0.4', 'animist:1'
    if c in ('LSO',):
        return 'sotho:1', 'animist:1'
    if c in ('BWA', 'NAM'):
        return 'tswana:0.5;khoisan:0.5', 'animist:1'
    if c == 'ZWE':
        return 'ndebele:0.4;shona:0.6', 'animist:1'
    if c in ('MOZ', 'SWZ'):
        return 'east_bantu:1', 'animist:1'
    if c in ('MDG', 'COM'):
        return 'malagasy:1', 'animist:1' if c == 'MDG' else 'sunni:1'
    if c in ('MUS', 'SYC', 'SHN'):
        return 'afro_caribbean:0.7;french:0.3', 'catholic:0.7;protestant:0.3'
    if c == 'CPV':
        return 'portuguese:0.4;afro_caribbean:0.6', 'catholic:1'
    # Asia
    if c == 'CHN':
        if name == 'Xinjiang':
            return 'uyghur:0.8;han:0.2', 'sunni:0.85;confucian:0.15'
        if name in ('Xizang', 'Qinghai'):
            return 'tibetan:1', 'mahayana:1'
        if name == 'Inner Mongol':
            return 'mongol:0.8;han:0.2', 'mahayana:0.8;confucian:0.2'
        if name in ('Heilongjiang', 'Jilin', 'Liaoning'):
            return 'manchu:0.5;han:0.5', 'confucian:1'
        return 'han:1', 'confucian:1'
    if c == 'MNG':
        return 'mongol:1', 'mahayana:1'
    if c in ('TWN', 'HKG', 'MAC'):
        return 'han:1', 'confucian:1'
    if c == 'JPN':
        return 'japanese:1', 'shinto:1'
    if c in ('KOR', 'PRK'):
        return 'korean:1', 'confucian:1'
    if c == 'VNM':
        return 'vietnamese:1', 'mahayana:1'
    if c == 'KHM':
        return 'khmer:1', 'theravada:1'
    if c == 'LAO':
        return 'lao:1', 'theravada:1'
    if c == 'THA':
        return ('malay:1', 'sunni:1') if lat < 7.5 else ('thai:1', 'theravada:1')
    if c == 'MMR':
        return 'burmese:1', 'theravada:1'
    if c in ('MYS', 'SGP', 'BRN'):
        if name in ('Sarawak', 'Sabah'):
            return 'dayak:0.7;malay:0.3', 'animist:0.7;sunni:0.3'
        return 'malay:1', 'sunni:1'
    if c == 'IDN':
        if name in ('Jawa Barat', 'Jawa Tengah', 'Jawa Timur', 'Yogyakarta', 'Jakarta Raya', 'Banten'):
            return 'javanese:1', 'sunni:1'
        if name == 'Bali':
            return 'balinese:1', 'hindu:1'
        if name in ('Papua', 'Papua Barat'):
            return 'papuan:1', 'animist:1'
        if name.startswith('Kalimantan'):
            return 'dayak:0.6;malay:0.4', 'animist:0.6;sunni:0.4'
        if name in ('Maluku', 'Nusa Tenggara Timur', 'Sulawesi Utara'):
            return 'malay:1', 'protestant:0.5;sunni:0.3;animist:0.2'
        return 'malay:1', 'sunni:1'
    if c == 'TLS':
        return 'malay:1', 'catholic:0.4;animist:0.6'
    if c == 'PHL':
        return ('moro:1', 'sunni:1') if owner.startswith('X') or (lat < 8.3 and lon > 121.8) else ('filipino:1', 'catholic:1')
    if c == 'IND':
        cu = IND_CULT.get(name, 'hindustani')
        if name in ('Punjab', 'Chandigarh', 'Himachal Pradesh'):
            return f'{cu}:1', 'sikh:0.4;hindu:0.35;sunni:0.25'
        if name in ('Jammu and Kashmir',):
            return f'{cu}:1', 'sunni:0.7;hindu:0.3'
        if name in ('Uttar Pradesh', 'Bihar', 'Delhi'):
            return f'{cu}:1', 'hindu:0.85;sunni:0.15'
        if name in ('Arunachal Pradesh', 'Nagaland', 'Mizoram', 'Meghalaya', 'Manipur'):
            return f'{cu}:1', 'animist:1'
        if name == 'Ladakh':
            return 'tibetan:1', 'mahayana:1'
        return f'{cu}:1', 'hindu:0.9;sunni:0.1'
    if c == 'BGD':
        return 'bengali:1', 'sunni:0.65;hindu:0.35'
    if c == 'PAK':
        if name == 'Sind':
            return 'sindhi:1', 'sunni:0.85;hindu:0.15'
        if name in ('K.P.', 'F.A.T.A.'):
            return 'pashtun:1', 'sunni:1'
        if name == 'Baluchistan':
            return 'baloch:0.7;pashtun:0.3', 'sunni:1'
        return 'punjabi:1', 'sunni:0.6;sikh:0.25;hindu:0.15'
    if c == 'LKA':
        return 'sinhalese:0.75;tamil:0.25', 'theravada:0.7;hindu:0.2;catholic:0.1'
    if c == 'NPL':
        return 'nepali:1', 'hindu:0.85;mahayana:0.15'
    if c == 'BTN':
        return 'tibetan:1', 'mahayana:1'
    if c == 'MDV':
        return 'sinhalese:1', 'sunni:1'
    if c == 'AFG':
        return ('tajik:1', 'sunni:1') if lat > 35.5 else ('pashtun:1', 'sunni:1')
    if c == 'UZB':
        return 'uzbek:0.8;tajik:0.2', 'sunni:1'
    if c == 'TJK':
        return 'tajik:1', 'sunni:1'
    if c == 'TKM':
        return 'turkmen:1', 'sunni:1'
    if c == 'KGZ':
        return 'kyrgyz:1', 'sunni:1'
    if c == 'KAZ':
        return 'kazakh:1', 'sunni:1'
    if c in ('SAU', 'YEM', 'OMN', 'ARE', 'QAT', 'BHR'):
        return 'arab:1', ('shia:0.6;sunni:0.4' if c == 'YEM' and lat > 14.5 else 'sunni:1')
    if c == 'RUS':
        if owner == 'CHN':
            return 'manchu:0.6;han:0.4', 'confucian:0.6;animist:0.4'
        return 'russian:0.5;siberian:0.5', 'orthodox:0.6;animist:0.4'
    # Oceania
    if c == 'AUS':
        return ('english:0.75;irish:0.25', 'protestant:0.75;catholic:0.25') if owner == 'GBR' else ('aboriginal:1', 'animist:1')
    if c == 'NZL':
        return 'maori:1', 'animist:1'
    if c in ('PNG', 'SLB', 'VUT', 'NCL', 'FJI'):
        return 'melanesian:1', 'animist:1'
    if c in ('GUM', 'MNP', 'PLW', 'FSM', 'MHL', 'KIR', 'NRU'):
        return 'micronesian:1', 'catholic:0.5;animist:0.5'
    if c in ('PYF', 'WSM', 'TON', 'COK', 'NIU', 'ASM', 'WLF', 'TUV', 'PCN', 'NFK'):
        return 'polynesian:1', 'protestant:0.4;animist:0.6'
    return '', ''


# ------------------------------------------------------------------ writing the content files
def slug_char(name):
    s = unicodedata.normalize('NFD', name)
    s = ''.join(ch for ch in s if unicodedata.category(ch) != 'Mn')
    return 'CHAR_' + re.sub(r'[^A-Za-z0-9]+', '_', s).strip('_').upper()


def write_content():
    # cultures and religions (appended once)
    cpath = os.path.join(CONTENT, 'cultures.json')
    cultures = json.load(open(cpath))
    have = {c['id'] for c in cultures}
    for cid, name, group, color in CULTURES:
        if cid not in have:
            cultures.append({'id': cid, 'name': name, 'group': group, 'color': color})
    json.dump(cultures, open(cpath, 'w'), ensure_ascii=False, indent=1)
    open(cpath, 'a').write('\n')
    rpath = os.path.join(CONTENT, 'religions.json')
    religions = json.load(open(rpath))
    have = {r['id'] for r in religions}
    for rid, name, color, group in RELIGIONS:
        if rid not in have:
            religions.append({'id': rid, 'name': name, 'color': color, 'group': group})
    json.dump(religions, open(rpath, 'w'), ensure_ascii=False, indent=1)
    open(rpath, 'a').write('\n')

    chars = []
    regions = json.load(open(os.path.join(CONTENT, 'regions.json')))
    natives = [(r['native'], r['name']) for r in regions if r.get('native')]
    for s in STATES:
        r = s['ruler']
        cid = slug_char(r['name'])
        chars.append({'id': cid, 'name': r['name'], 'title': r['title'], 'born': r['born'], 'state': s['id'], 'role': 'ruler',
                      'traits': r['traits'], 'ideology': s['ideo'], 'religion': s['religion'], 'culture': s['culture'],
                      'competence': {'admin': 3, 'diplo': 3, 'mil': 3}, 'health': 80, 'persona': r['persona'], **({'diesAround': r['diesAround']} if r.get('diesAround') else {})})
        ti, tm, tn, ta = s['tech']
        d = {
            'id': s['id'], 'name': s['name'], 'adjective': s['adj'], 'color': s['color'], 'tier': s['tier'], 'government': s['gov'],
            'rulingIdeology': s['ideo'], 'primaryCulture': s['culture'], 'acceptedCultures': s.get('accepted', []), 'stateReligion': s['religion'],
            'tolerance': 30, 'ruler': cid, 'taxLevel': s.get('tax', 'medium'), 'tariffLevel': s.get('tariff', 'medium'),
            'stability': s.get('stability', 0), 'legitimacy': 50, 'prestige': s.get('prestige', 5),
            'army': {'size': s['army'][0], 'quality': s['army'][1]}, 'navy': {'ships': s['navy'][0], 'quality': s['navy'][1], 'steam': s['navy'][2]},
            'literacy': s['lit'], 'industry': s['ind'], 'tech': {'industry': ti, 'military': tm, 'naval': tn, 'admin': ta}, 'reforms': {},
            'flags': s.get('flags', {}), 'movements': [], 'colonies': [], 'debtMonths': s.get('debtMonths', 0), 'playable': s.get('playable', True),
        }
        for k in ('overlord', 'autonomy', 'sphereOf', 'influence'):
            if s.get(k):
                d[k] = s[k]
        if s.get('notes'):
            d['notes'] = s['notes']
        json.dump(d, open(os.path.join(CONTENT, 'states', f"{s['id']}.json"), 'w'), ensure_ascii=False, indent=2)
        open(os.path.join(CONTENT, 'states', f"{s['id']}.json"), 'a').write('\n')
    # native lands: one pseudo-state per region (docs/11 § 9.1)
    for nid, rname in natives:
        cu, rel = NATIVE_CULTURE.get(nid, ('north_american_native', 'animist'))
        cid = f'CHAR_NATIVE_{nid}'
        chars.append({'id': cid, 'name': 'Conselho dos chefes', 'title': f'Chefes das terras nativas ({rname})', 'born': '1790-01', 'state': nid,
                      'role': 'ruler', 'traits': ['proud'], 'ideology': 'conservative', 'religion': rel, 'culture': cu,
                      'competence': {'admin': 1, 'diplo': 1, 'mil': 3}, 'health': 100,
                      'persona': 'Os chefes das aldeias e clãs que nenhum Estado governa ainda; resistem a quem chega para tomar a terra.'})
        d = {'id': nid, 'name': f'Terras nativas ({rname})', 'adjective': 'nativo', 'color': '#b8ab8f', 'tier': 'insurgent', 'government': 'confederation',
             'rulingIdeology': 'conservative', 'primaryCulture': cu, 'acceptedCultures': [], 'stateReligion': rel, 'tolerance': 50, 'ruler': cid,
             'taxLevel': 'low', 'tariffLevel': 'low', 'stability': 0, 'legitimacy': 50, 'prestige': 0, 'army': {'size': 5, 'quality': 25},
             'navy': {'ships': 0, 'quality': 0, 'steam': False}, 'literacy': 0.0, 'industry': 0, 'tech': {'industry': 0.2, 'military': 0.3, 'naval': 0.0, 'admin': 0.1},
             'reforms': {}, 'flags': {'native': True}, 'movements': [], 'colonies': [], 'debtMonths': 0, 'playable': False,
             'notes': 'Terras sem Estado: colonizáveis (docs/11 § 9).'}
        json.dump(d, open(os.path.join(CONTENT, 'states', f'{nid}.json'), 'w'), ensure_ascii=False, indent=2)
        open(os.path.join(CONTENT, 'states', f'{nid}.json'), 'a').write('\n')
    json.dump(chars, open(os.path.join(CONTENT, 'characters', 'world.json'), 'w'), ensure_ascii=False, indent=1)
    open(os.path.join(CONTENT, 'characters', 'world.json'), 'a').write('\n')
    # key places (appended once)
    kpath = os.path.join(HERE, '..', 'keyplaces.csv')
    lines = open(kpath).read().splitlines()
    have = {l.split(',')[0] for l in lines[1:]}
    with open(kpath, 'a') as fh:
        for kid, name, lon, lat in KEYPLACES:
            if kid not in have:
                fh.write(f'{kid},{name},{lon},{lat}\n')
    print('states', len(STATES), 'natives', len(natives), 'characters', len(chars), file=sys.stderr)


if __name__ == '__main__':
    write_content()
