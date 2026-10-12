// Procedural name pools by culture (pt-BR renderings where usual).
const POOLS: Record<string, { first: string[]; last: string[] }> = {
  german: {
    first: ['Friedrich', 'Wilhelm', 'Karl', 'Heinrich', 'Otto', 'Ludwig', 'Georg', 'Ernst', 'August', 'Johann', 'Albrecht', 'Max', 'Hermann', 'Gustav', 'Theodor'],
    last: ['von Arnim', 'von Bülow', 'Hartmann', 'von Roon', 'Schulze', 'von Stein', 'Richter', 'von Wedel', 'Mevissen', 'Hansemann', 'von Gerlach', 'Lasker', 'von Moltke', 'Camphausen', 'Rotteck'],
  },
  french: {
    first: ['Louis', 'Charles', 'Henri', 'Jules', 'Adolphe', 'François', 'Victor', 'Émile', 'Pierre', 'Jean', 'Edmond', 'Léon', 'Gustave'],
    last: ['Dufaure', 'Barrot', 'Molé', 'de Broglie', 'Ledru', 'Favre', 'Rouher', 'Duvergier', 'Lamartine', 'Cavaignac', 'Billault', 'Persigny', 'Ollivier'],
  },
  english: {
    first: ['William', 'John', 'George', 'Henry', 'Edward', 'Charles', 'Robert', 'Thomas', 'Frederick', 'Arthur'],
    last: ['Russell', 'Grey', 'Stanley', 'Granville', 'Clarendon', 'Cardwell', 'Northcote', 'Lowe', 'Childers', 'Goschen', 'Hartington'],
  },
  russian: {
    first: ['Aleksandr', 'Nikolai', 'Mikhail', 'Pavel', 'Dmitri', 'Konstantin', 'Ivan', 'Pyotr', 'Sergei', 'Vasili', 'Andrei'],
    last: ['Orlov', 'Kiselev', 'Menshikov', 'Panin', 'Valuev', 'Shuvalov', 'Tolstoi', 'Miliutin', 'Bludov', 'Golovnin', 'Ignatiev', 'Loris-Melikov'],
  },
  north_italian: {
    first: ['Giuseppe', 'Carlo', 'Luigi', 'Giovanni', 'Massimo', 'Camillo', 'Alfonso', 'Urbano', 'Marco', 'Bettino'],
    last: ["d'Azeglio", 'Rattazzi', 'La Marmora', 'Lanza', 'Ricasoli', 'Minghetti', 'Sella', 'Menabrea', 'Balbo', 'Gioberti'],
  },
  south_italian: {
    first: ['Francesco', 'Ferdinando', 'Gennaro', 'Salvatore', 'Antonio', 'Raffaele', 'Pasquale', 'Luigi'],
    last: ['Filangieri', 'Carafa', 'Pignatelli', 'Settembrini', 'Poerio', 'Del Carretto', 'Troya', 'Spaventa'],
  },
  spanish: {
    first: ['Juan', 'José', 'Francisco', 'Ramón', 'Leopoldo', 'Baldomero', 'Salustiano', 'Joaquín', 'Antonio', 'Práxedes'],
    last: ['Narváez', "O'Donnell", 'Olózaga', 'Mendizábal', 'Bravo Murillo', 'Prim', 'Serrano', 'Cánovas', 'Sagasta', 'Pidal'],
  },
  portuguese: {
    first: ['José', 'António', 'Rodrigo', 'Duarte', 'Joaquim', 'Luís', 'Manuel', 'Fontes'],
    last: ['Costa Cabral', 'Saldanha', 'Sá da Bandeira', 'Loulé', 'Fontes Pereira', 'Passos Manuel', 'Palmela', 'Terceira'],
  },
  turkish: {
    first: ['Mehmed', 'Ali', 'Ahmed', 'Mustafa', 'Fuad', 'Mahmud', 'Halil', 'Hüseyin', 'İbrahim', 'Said'],
    last: ['Paxá', 'Efêndi', 'Bei'],
  },
  arab: {
    first: ['Muhammad', 'Ahmad', 'Abbas', 'Said', 'Ismail', 'Tawfiq', 'Husayn', 'Abd al-Rahman', 'Yusuf', 'Khalil'],
    last: ['Paxá', 'Bei', 'al-Masri', 'al-Shami', 'al-Halabi'],
  },
  persian: {
    first: ['Mirza Abbas', 'Mirza Taqi', 'Mirza Hossein', 'Mirza Ali', 'Mohammad Hasan', 'Mirza Aqa'],
    last: ['Khan', 'Khan Qajar', 'Amir Kabir', 'Nuri', 'Sepahsalar'],
  },
  polish: {
    first: ['Adam', 'Józef', 'Jan', 'Stanisław', 'Ludwik', 'Karol', 'Henryk', 'Aleksander'],
    last: ['Czartoryski', 'Wielopolski', 'Dembiński', 'Mierosławski', 'Zamoyski', 'Potocki', 'Sapieha', 'Lubomirski'],
  },
  hungarian: {
    first: ['Lajos', 'Ferenc', 'István', 'Gyula', 'József', 'Kálmán', 'Miklós'],
    last: ['Széchenyi', 'Eötvös', 'Tisza', 'Teleki', 'Esterházy', 'Szemere', 'Klapka'],
  },
  czech: { first: ['František', 'Karel', 'Josef', 'Jan', 'Václav'], last: ['Palacký', 'Rieger', 'Havlíček', 'Šafařík', 'Thun'] },
  greek: { first: ['Ioannis', 'Alexandros', 'Konstantinos', 'Dimitrios', 'Andreas', 'Georgios'], last: ['Kolettis', 'Mavrokordatos', 'Kanaris', 'Trikoupis', 'Koumoundouros', 'Deligiannis'] },
  serbian: { first: ['Ilija', 'Jovan', 'Nikola', 'Milan', 'Stevan', 'Aleksa'], last: ['Garašanin', 'Ristić', 'Pašić', 'Hristić', 'Simić', 'Nenadović'] },
  romanian: { first: ['Ion', 'Mihail', 'Alexandru', 'Nicolae', 'Dimitrie', 'Barbu'], last: ['Brătianu', 'Kogălniceanu', 'Rosetti', 'Golescu', 'Știrbei', 'Catargiu'] },
  swedish: { first: ['Carl', 'Gustaf', 'Louis', 'Erik', 'Johan', 'Oscar'], last: ['De Geer', 'Gripenstedt', 'Posse', 'Lagerheim', 'Boström', 'Mannerheim'] },
  danish: { first: ['Carl', 'Christian', 'Ditlev', 'Orla', 'Frederik', 'Anders'], last: ['Hall', 'Monrad', 'Lehmann', 'Bluhme', 'Moltke', 'Estrup'] },
  dutch: { first: ['Johan', 'Willem', 'Gijsbert', 'Jan', 'Pieter', 'Abraham'], last: ['Thorbecke', 'van Hall', 'Kappeyne', 'Heemskerk', 'Kuyper', 'van Zuylen'] },
  brazilian: { first: ['Honório', 'Paulino', 'Eusébio', 'Teófilo', 'José', 'Bernardo', 'Joaquim', 'Antônio', 'Francisco', 'Zacarias'], last: ['Carneiro Leão', 'Soares de Sousa', 'de Queirós', 'Ottoni', 'Vasconcelos', 'Nabuco', 'Paranhos', 'Saraiva', 'Silveira Lobo', 'Cotegipe'] },
  hispano_american: { first: ['José', 'Juan', 'Manuel', 'Bernardo', 'Domingo', 'Bartolomé', 'Benito', 'Francisco', 'Miguel', 'Ramón'], last: ['Rosas', 'Sarmiento', 'Mitre', 'Juárez', 'Portales', 'Montt', 'Santander', 'Mosquera', 'Lerdo', 'Castilla'] },
  yankee: { first: ['John', 'Henry', 'Daniel', 'James', 'William', 'Abraham', 'Stephen', 'Thaddeus', 'Charles', 'Horace'], last: ['Clay', 'Webster', 'Calhoun', 'Douglas', 'Seward', 'Sumner', 'Greeley', 'Polk', 'Stevens', 'Chase'] },
  japanese: { first: ['Toshimichi', 'Takamori', 'Hirobumi', 'Aritomo', 'Kaoru', 'Shigenobu', 'Tomomi', 'Naosuke', 'Masahiro', 'Yoshinobu'], last: ['Ōkubo', 'Saigō', 'Itō', 'Yamagata', 'Inoue', 'Ōkuma', 'Iwakura', 'Ii', 'Abe', 'Matsudaira'] },
  han: { first: ['Guofan', 'Hongzhang', 'Zongtang', 'Zexu', 'Yixin', 'Kangxi', 'Wenxiang', 'Baozhen', 'Zhidong', 'Youwei'], last: ['Zeng', 'Li', 'Zuo', 'Lin', 'Gong', 'Wen', 'Shen', 'Zhang', 'Kang', 'Liang'] },
  default: {
    first: ['Alexandre', 'Constantino', 'Nicolau', 'Jorge', 'Teodoro', 'Leopoldo', 'Frederico', 'Luís', 'Carlos'],
    last: ['de Valmont', 'Ardeleanu', 'Kristensen', 'Arslan', 'Vasquez', 'Brandt', 'Novak', 'Lindqvist'],
  },
};

const ALIAS: Record<string, string> = {
  afro_brazilian: 'brazilian',
  mexican: 'hispano_american',
  central_american: 'hispano_american',
  colombian: 'hispano_american',
  venezuelan: 'hispano_american',
  andean_creole: 'hispano_american',
  chilean: 'hispano_american',
  platine: 'hispano_american',
  afro_american: 'yankee',
  french_canadian: 'french',
  manchu: 'han',
  dutch: 'dutch',
  flemish: 'dutch',
  walloon: 'french',
  occitan: 'french',
  breton: 'french',
  scottish: 'english',
  welsh: 'english',
  irish: 'english',
  norwegian: 'swedish',
  icelandic: 'danish',
  ukrainian: 'russian',
  belarusian: 'russian',
  bulgarian: 'serbian',
  croatian: 'serbian',
  slovene: 'czech',
  slovak: 'czech',
  bosniak: 'turkish',
  albanian: 'turkish',
  kurdish: 'arab',
  azeri: 'persian',
  tatar: 'turkish',
  catalan: 'spanish',
  basque: 'spanish',
  galician: 'spanish',
  finnish: 'swedish',
  estonian: 'german',
  latvian: 'german',
  lithuanian: 'polish',
  berber: 'arab',
  caucasian: 'turkish',
  maltese: 'south_italian',
  armenian: 'russian',
  georgian: 'russian',
};

export function namePool(culture: string): { first: string[]; last: string[] } {
  return POOLS[culture] ?? POOLS[ALIAS[culture] ?? ''] ?? POOLS.default;
}

export function rulerTitle(government: string, culture: string): string {
  if (government === 'republic') return 'Presidente';
  if (government === 'theocracy') return 'Papa';
  if (government === 'dictatorship') return 'Chefe de Estado';
  if (['turkish', 'arab', 'persian'].includes(culture)) return 'Soberano';
  return 'Monarca';
}

/** spec 0.16.0 vid-1: the pool key a culture uses (for the female names of the common lives) */
export function namePoolKey(culture: string): string {
  return POOLS[culture] ? culture : POOLS[ALIAS[culture] ?? ''] ? ALIAS[culture] : 'default';
}
