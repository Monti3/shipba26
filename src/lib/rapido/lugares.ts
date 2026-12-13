/**
 * Diccionario liviano de lugares en español (rioplatense incluido) para el
 * carril rápido. Sin red ni LLM: se arma un Map en memoria al cargar el módulo.
 *
 * Formato compacto: "Nombre|lat|lon|alias;alias|*"
 *  - El nombre es el que se muestra; también se reconoce.
 *  - Los alias se escriben como se dicen (con o sin tildes, «EE.UU.» incluido).
 *  - «*» = ambiguo (palabra común en español: «Cuba», «Chad», «Granada»…):
 *    solo cuenta si en el texto empieza con mayúscula.
 *  - Coordenadas: centroide aproximado (países) o centro (ciudades).
 */

export type Lugar = {
  nombre: string;
  lat: number;
  lon: number;
  tipo: "pais" | "ciudad";
  ambiguo: boolean;
};

const PAISES = `
Afganistán|33.9|67.7
Albania|41.2|20.2
Alemania|51.2|10.4
Andorra|42.5|1.6
Angola|-11.2|17.9
Antigua y Barbuda|17.1|-61.8
Arabia Saudita|23.9|45.1|arabia saudí;arabia
Argelia|28.0|1.7
Argentina|-38.4|-63.6|la argentina
Armenia|40.1|45.0
Australia|-25.3|133.8
Austria|47.5|14.6
Azerbaiyán|40.1|47.6
Bahamas|25.0|-77.4|las bahamas
Bangladés|23.7|90.4|bangladesh
Barbados|13.2|-59.5
Baréin|26.0|50.6|bahrein;bahréin
Bélgica|50.5|4.5
Belice|17.2|-88.5
Benín|9.3|2.3
Bielorrusia|53.7|27.9
Birmania|21.9|95.9|myanmar
Bolivia|-16.3|-63.6
Bosnia y Herzegovina|43.9|17.7|bosnia
Botsuana|-22.3|24.7|botswana
Brasil|-14.2|-51.9
Brunéi|4.5|114.7|brunei
Bulgaria|42.7|25.5
Burkina Faso|12.2|-1.6
Burundi|-3.4|29.9
Bután|27.5|90.4
Cabo Verde|16.0|-24.0
Camboya|12.6|104.9
Camerún|7.4|12.4
Canadá|56.1|-106.3
Catar|25.4|51.2|qatar
Chad|15.5|18.7||*
Chile|-35.7|-71.5||*
China|35.9|104.2
Chipre|35.1|33.4
Colombia|4.6|-74.3
Comoras|-11.9|43.9
Congo|-0.2|15.8|república del congo|*
República Democrática del Congo|-4.0|21.8|rd congo;rdc
Corea del Sur|35.9|127.8|corea;surcorea;república de corea
Corea del Norte|40.3|127.5|norcorea
Costa de Marfil|7.5|-5.5
Costa Rica|9.7|-83.8
Croacia|45.1|15.2
Cuba|21.5|-77.8||*
Dinamarca|56.3|9.5
Dominica|15.4|-61.4||*
Ecuador|-1.8|-78.2||*
Egipto|26.8|30.8
El Salvador|13.8|-88.9
Emiratos Árabes Unidos|23.4|53.8|emiratos;emiratos árabes;eau
Eritrea|15.2|39.8
Eslovaquia|48.7|19.7
Eslovenia|46.2|14.9
España|40.5|-3.7
Estados Unidos|39.8|-98.6|ee.uu.;eeuu;ee uu;usa;u.s.a.;estados unidos de américa;norteamérica;yanquilandia;eua;e.u.a.
Estonia|58.6|25.0
Esuatini|-26.5|31.5|suazilandia;eswatini
Etiopía|9.1|40.5
Filipinas|12.9|121.8
Finlandia|61.9|25.7
Fiyi|-17.7|178.1|fiji
Francia|46.2|2.2
Gabón|-0.8|11.6
Gambia|13.4|-15.3
Georgia|42.3|43.4
Ghana|7.9|-1.0
Granada|12.1|-61.7||*
Grecia|39.1|21.8
Guatemala|15.8|-90.2
Guinea|9.9|-9.7||*
Guinea-Bisáu|11.8|-15.2|guinea bisáu;guinea bissau
Guinea Ecuatorial|1.6|10.3
Guyana|4.9|-58.9
Haití|19.0|-72.3
Honduras|15.2|-86.2
Hungría|47.2|19.5
India|20.6|79.0|la india
Indonesia|-0.8|113.9
Irak|33.2|43.7|iraq
Irán|32.4|53.7
Irlanda|53.4|-8.2
Islandia|64.9|-19.0
Islas Marshall|7.1|171.2|marshall
Islas Salomón|-9.6|160.2|salomón
Israel|31.0|34.9||*
Italia|41.9|12.6
Jamaica|18.1|-77.3
Japón|36.2|138.3
Jordania|30.6|36.2
Kazajistán|48.0|66.9|kazajstán;kazakhstan
Kenia|-0.0|37.9|kenya
Kirguistán|41.2|74.8
Kiribati|1.9|-157.4
Kosovo|42.6|20.9
Kuwait|29.3|47.5
Laos|19.9|102.5
Lesoto|-29.6|28.2|lesotho
Letonia|56.9|24.6
Líbano|33.9|35.9
Liberia|6.4|-9.4
Libia|26.3|17.2
Liechtenstein|47.2|9.6
Lituania|55.2|23.9
Luxemburgo|49.8|6.1
Macedonia del Norte|41.6|21.7|macedonia
Madagascar|-18.8|46.9
Malasia|4.2|102.0|malaysia
Malaui|-13.3|34.3|malawi
Maldivas|3.2|73.2
Malí|17.6|-4.0|mali
Malta|35.9|14.4
Marruecos|31.8|-7.1
Mauricio|-20.3|57.6||*
Mauritania|21.0|-10.9
México|23.6|-102.6|méjico
Micronesia|7.4|150.6
Moldavia|47.4|28.4|moldova
Mónaco|43.7|7.4
Mongolia|46.9|103.8
Montenegro|42.7|19.4
Mozambique|-18.7|35.5
Namibia|-22.9|18.5
Nauru|-0.5|166.9
Nepal|28.4|84.1
Nicaragua|12.9|-85.2
Níger|17.6|8.1
Nigeria|9.1|8.7
Noruega|60.5|8.5
Nueva Zelanda|-40.9|174.9|nueva zelandia
Omán|21.5|55.9
Países Bajos|52.1|5.3|holanda
Pakistán|30.4|69.3
Palaos|7.5|134.6|palau
Palestina|31.9|35.2|cisjordania;gaza
Panamá|8.5|-80.8
Papúa Nueva Guinea|-6.3|143.9
Paraguay|-23.4|-58.4
Perú|-9.2|-75.0
Polonia|51.9|19.1
Portugal|39.4|-8.2
Reino Unido|55.4|-3.4|inglaterra;gran bretaña;uk;escocia;gales
República Centroafricana|6.6|20.9
República Checa|49.8|15.5|chequia
República Dominicana|18.7|-70.2|dominicana
Ruanda|-1.9|29.9|rwanda
Rumania|45.9|25.0|rumanía
Rusia|61.5|105.3|federación rusa
Samoa|-13.8|-172.1
San Cristóbal y Nieves|17.3|-62.7
San Marino|43.9|12.5
San Vicente y las Granadinas|13.3|-61.2
Santa Lucía|13.9|-61.0
Santo Tomé y Príncipe|0.2|6.6
Senegal|14.5|-14.5
Serbia|44.0|21.0
Seychelles|-4.7|55.5
Sierra Leona|8.5|-11.8
Singapur|1.35|103.8|singapore
Siria|34.8|39.0
Somalia|5.2|46.2
Sri Lanka|7.9|80.8
Sudáfrica|-30.6|22.9|sud áfrica
Sudán|12.9|30.2
Sudán del Sur|6.9|31.3
Suecia|60.1|18.6
Suiza|46.8|8.2
Surinam|3.9|-56.0
Tailandia|15.9|101.0
Taiwán|23.7|121.0|taiwan
Tanzania|-6.4|34.9
Tayikistán|38.9|71.3
Timor Oriental|-8.9|125.7
Togo|8.6|0.8||*
Tonga|-21.2|-175.2||*
Trinidad y Tobago|10.7|-61.2|trinidad
Túnez|33.9|9.5
Turkmenistán|39.0|59.6
Turquía|39.0|35.2|turquia;türkiye
Tuvalu|-7.1|177.6
Ucrania|48.4|31.2
Uganda|1.4|32.3
Uruguay|-32.5|-55.8|la banda oriental
Uzbekistán|41.4|64.6
Vanuatu|-15.4|166.9
Vaticano|41.9|12.45|ciudad del vaticano
Venezuela|6.4|-66.6
Vietnam|14.1|108.3
Yemen|15.6|48.5
Yibuti|11.8|42.6|djibouti
Zambia|-13.1|27.8
Zimbabue|-19.0|29.2|zimbabwe
Groenlandia|72.0|-40.0
Puerto Rico|18.2|-66.5
Hong Kong|22.3|114.2
Sahara Occidental|24.2|-12.9
Islas Malvinas|-51.8|-59.5|malvinas;las malvinas
Antártida|-80.0|0.0|antártica;la antártida
`;

const CIUDADES = `
Buenos Aires|-34.6|-58.4|baires;capital federal;caba
Córdoba|-31.4|-64.2
Rosario|-32.95|-60.65||*
Mendoza|-32.9|-68.8
La Plata|-34.9|-57.95
Mar del Plata|-38.0|-57.55|mardel
Salta|-24.8|-65.4||*
Tucumán|-26.8|-65.2
Bariloche|-41.1|-71.3|san carlos de bariloche
Ushuaia|-54.8|-68.3
Neuquén|-38.95|-68.06
Montevideo|-34.9|-56.2
Punta del Este|-34.96|-54.95
Asunción|-25.3|-57.6||*
Santiago de Chile|-33.45|-70.67|santiago|*
Valparaíso|-33.05|-71.6
Lima|-12.05|-77.04||*
La Paz|-16.5|-68.15||*
Quito|-0.18|-78.47
Bogotá|4.71|-74.07
Medellín|6.24|-75.58
Caracas|10.48|-66.9
São Paulo|-23.55|-46.63|san pablo;sao paulo
Río de Janeiro|-22.9|-43.2|rio de janeiro
Brasilia|-15.8|-47.9
Florianópolis|-27.6|-48.55|floripa
Ciudad de México|19.43|-99.13|cdmx;distrito federal
Guadalajara|20.67|-103.35
Monterrey|25.67|-100.31
Cancún|21.16|-86.85
La Habana|23.11|-82.37|habana
Nueva York|40.71|-74.0|new york;nyc
San Francisco|37.77|-122.42
Los Ángeles|34.05|-118.24|los angeles
Miami|25.76|-80.19
Chicago|41.88|-87.63
Boston|42.36|-71.06
Seattle|47.6|-122.33
Austin|30.27|-97.74
Washington|38.9|-77.04
Silicon Valley|37.39|-122.08|sillicon valley;valle del silicio
Toronto|43.65|-79.38
Vancouver|49.28|-123.12
Montreal|45.5|-73.57
Madrid|40.42|-3.7
Barcelona|41.39|2.17
Valencia|39.47|-0.38||*
Sevilla|37.39|-5.98
Bilbao|43.26|-2.93
Lisboa|38.72|-9.14
Oporto|41.15|-8.61|porto
París|48.86|2.35|paris
Lyon|45.76|4.84
Marsella|43.3|5.37
Londres|51.51|-0.13|london
Mánchester|53.48|-2.24|manchester
Edimburgo|55.95|-3.19
Dublín|53.35|-6.26|dublin
Berlín|52.52|13.4|berlin
Múnich|48.14|11.58|munich
Hamburgo|53.55|9.99
Fráncfort|50.11|8.68|frankfurt
Ámsterdam|52.37|4.9|amsterdam
Bruselas|50.85|4.35
Roma|41.9|12.5||*
Milán|45.46|9.19|milan
Florencia|43.77|11.26||*
Venecia|45.44|12.32
Nápoles|40.85|14.27
Viena|48.21|16.37
Praga|50.08|14.44
Budapest|47.5|19.04
Varsovia|52.23|21.01
Zúrich|47.38|8.54|zurich
Ginebra|46.2|6.14
Estocolmo|59.33|18.07
Oslo|59.91|10.75
Copenhague|55.68|12.57
Helsinki|60.17|24.94
Atenas|37.98|23.73
Estambul|41.01|28.98
Moscú|55.76|37.62|moscu
San Petersburgo|59.93|30.36
Kiev|50.45|30.52|kyiv
Tel Aviv|32.09|34.78
Jerusalén|31.77|35.21
Dubái|25.2|55.27|dubai
Abu Dabi|24.45|54.38|abu dhabi
Doha|25.29|51.53
El Cairo|30.04|31.24|cairo
Marrakech|31.63|-8.0
Nairobi|-1.29|36.82
Lagos|6.52|3.38||*
Ciudad del Cabo|-33.92|18.42|cape town
Johannesburgo|-26.2|28.05
Bombay|19.08|72.88|mumbai
Nueva Delhi|28.61|77.21|delhi
Bangalore|12.97|77.59|bengaluru
Pekín|39.9|116.4|beijing;pekin
Shanghái|31.23|121.47|shanghai;shangai
Shenzhen|22.54|114.06
Tokio|35.68|139.69|tokyo
Osaka|34.69|135.5
Kioto|35.01|135.77|kyoto
Seúl|37.57|126.98|seul;seoul
Busan|35.18|129.08
Taipéi|25.03|121.57|taipei
Bangkok|13.76|100.5
Hanói|21.03|105.85|hanoi
Yakarta|-6.21|106.85|jakarta
Bali|-8.34|115.09
Manila|14.6|120.98
Kuala Lumpur|3.14|101.69
Sídney|-33.87|151.21|sidney;sydney
Melbourne|-37.81|144.96
Auckland|-36.85|174.76
`;

/** Normaliza para comparar: minúsculas, sin tildes, sin puntos, espacios simples. */
export function normalizar(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\./g, "")
    .replace(/[-–]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function cargar(texto: string, tipo: Lugar["tipo"], destino: Map<string, Lugar>) {
  for (const linea of texto.split("\n")) {
    if (!linea.trim()) continue;
    const [nombre, lat, lon, alias = "", marca = ""] = linea.split("|");
    const lugar: Lugar = { nombre, lat: +lat, lon: +lon, tipo, ambiguo: marca === "*" };
    const claves = [nombre, ...alias.split(";").filter(Boolean)];
    for (const c of claves) {
      const k = normalizar(c);
      // Los países ganan a las ciudades homónimas («México», «Panamá»…).
      if (!destino.has(k)) destino.set(k, lugar);
    }
  }
}

export const LUGARES: Map<string, Lugar> = new Map();
cargar(PAISES, "pais", LUGARES);
cargar(CIUDADES, "ciudad", LUGARES);

/** Máximo de palabras de una clave («san vicente y las granadinas» = 5). */
export const MAX_PALABRAS_LUGAR = Math.max(...[...LUGARES.keys()].map((k) => k.split(" ").length));
