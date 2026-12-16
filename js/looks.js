// Player looks: hand-written overrides + deterministic defaults. Plain JSON out, built once at load.
// Override string: 'hairstyle|beard|height|build|boots|skin|hair|beardColour' (empty field = use default).
// Colour codes: hair k=black br=dark brown lb=light brown bl=blond db=dark blond gi=ginger gy=grey wh=white;
// boots w k o y(volt) p b g r s gd pr t, 'a+b' = boots + second colour. Beards: n s(stubble) sh(short) f(full) g(goatee) m(moustache).
const HC = { k: '#1a1a1a', br: '#3b2a1a', lb: '#6a4a2a', bl: '#d9b66a', db: '#c9a35a', gi: '#b0623a', gy: '#9a9a9a', wh: '#d8d8d8' };
const BC = { w: '#f2f2f2', k: '#111111', o: '#ff7a1a', y: '#d4ff00', p: '#ff4fa3', b: '#1e63ff', g: '#22c55e', r: '#e11d2a', s: '#c0c8d0', gd: '#d4af37', pr: '#7a3cff', t: '#16c7b8' };
const BEARD = { n: 'none', s: 'stubble', sh: 'short', f: 'full', g: 'goatee', m: 'moustache' };
const HS = ['buzz', 'short', 'crop', 'quiff', 'slick', 'curly', 'afro', 'long', 'bun', 'mohawk', 'dreads', 'braids', 'bald', 'headband'];

const RAW = {
  // ---- Arsenal ----
  'David Raya': 'short|sh|183|normal|b|1|k',
  'Kepa Arrizabalaga': 'short|s|186|normal|o|0|br',
  'William Saliba': 'crop|s|192|normal|k+o|3|k',
  'Gabriel Magalhães': 'buzz|sh|190|strong|w+b|3|k',
  'Ben White': 'curly|s|186|normal|g|1|br',
  'Jurriën Timber': 'crop|s|179|normal|y|2|br',
  'Riccardo Calafiori': 'curly|s|188|normal|b|1|k',
  'Piero Hincapié': 'short|n|184|normal|y|1|k',
  'Declan Rice': 'short|n|188|strong|w+b|0|lb',
  'Martín Zubimendi': 'short|s|181|slim|b|0|br',
  'Martin Ødegaard': 'quiff|n|178|slim|w+p|0|db',
  'Mikel Merino': 'short|s|189|strong|r|0|br',
  'Eberechi Eze': 'curly|s|178|normal|y|3|k',
  'Bukayo Saka': 'short|n|178|slim|r+w|3|k',
  'Gabriel Martinelli': 'short|n|178|normal|y|2|k',
  'Viktor Gyökeres': 'short|sh|187|strong|k+o|0|lb',
  'Leandro Trossard': 'crop|s|172|slim|p|0|br',
  'Gabriel Jesus': 'crop|s|175|normal|y|2|k',
  // ---- Icons ----
  'Pelé': 'short|n|173|normal|w|4|k',
  'Diego Maradona': 'curly|n|165|strong|w+b|1|k',
  'Lionel Messi': 'short|f|170|normal|w+gd|1|br',
  'Zinedine Zidane': 'bald|s|185|normal|k|1|k',
  'Ronaldo Nazário': 'short|n|183|strong|y|2|k',
  'Johan Cruyff': 'long|n|180|slim|w|0|br',
  'Cristiano Ronaldo': 'slick|s|187|strong|k+gd|1|k',
  'Ronaldinho': 'headband|g|181|normal|y|3|k',
  'Paolo Maldini': 'slick|s|186|normal|k|0|k',
  'Thierry Henry': 'buzz|s|188|strong|r|3|k',
  'Andrés Iniesta': 'short|n|171|slim|w|0|br',
  'Xavi': 'short|s|170|slim|b|0|br',
  'Gianluigi Buffon': 'short|s|192|normal|g|0|k',
  'Kaká': 'crop|n|186|slim|w|1|br',
  'Dennis Bergkamp': 'short|n|189|normal|o|0|br',
  'Patrick Vieira': 'buzz|n|192|strong|b|3|k',
  // ---- the big stars ----
  'Erling Haaland': 'bun|n|194|strong|k+gd|0|bl',
  'Kylian Mbappé': 'buzz|s|178|normal|o|3|k',
  'Mohamed Salah': 'curly|f|175|normal|b|2|k',
  'Rodri': 'short|s|191|strong|w|0|br',
  'Jude Bellingham': 'crop|s|186|strong|pr|2|k',
  'Lamine Yamal': 'short|n|180|slim|b|2|k',
  'Harry Kane': 'short|s|188|strong|k|0|lb',
  'Ousmane Dembélé': 'buzz|g|178|slim|g|3|k',
  'Thibaut Courtois': 'short|s|200|normal|b|0|br',
  'Vinícius Júnior': 'short|n|176|slim|y|3|k',
  'Cole Palmer': 'short|n|185|slim|b|2|k',
  'Virgil van Dijk': 'short|sh|195|strong|k|3|k',
  'Federico Valverde': 'short|n|182|strong|b|1|k',
  'Pedri': 'short|n|174|slim|y|1|k',
  'Raphinha': 'short|s|176|slim|y|2|k',
  'Jan Oblak': 'short|s|188|normal|y|0|k',
  'Joshua Kimmich': 'short|s|177|slim|b|0|br',
  'Jamal Musiala': 'curly|s|184|slim|o|2|k',
  'Lautaro Martínez': 'slick|s|174|strong|k+o|1|k',
  'Mike Maignan': 'short|g|191|normal|r|3|k',
  'Alisson Becker': 'short|sh|191|strong|y|1|k',
  'Alexander Isak': 'short|n|192|slim|k+gd|2|k',
  'Gianluigi Donnarumma': 'short|s|196|normal|b|0|k',
  'Rúben Dias': 'short|s|187|strong|w|1|k',
  'Bernardo Silva': 'short|n|173|slim|w|1|k',
  'Robert Lewandowski': 'short|s|185|strong|w|0|lb',
  'Julián Álvarez': 'short|n|170|slim|b|1|k',
  'Gregor Kobel': 'short|s|194|normal|y|0|br',
  'Achraf Hakimi': 'short|g|181|slim|o|2|k',
  'Vitinha': 'short|s|172|slim|p|1|k',
  'Khvicha Kvaratskhelia': 'short|s|183|slim|b|0|k',
  'Nicolò Barella': 'short|sh|172|normal|b|1|k',
  'Kevin De Bruyne': 'short|sh|181|normal|k|0|gi',
  'Emiliano Martínez': 'short|s|195|strong|y|1|k',
  'Moisés Caicedo': 'short|n|178|normal|b|2|k',
  'Florian Wirtz': 'short|n|177|slim|y|0|br',
  'Phil Foden': 'short|n|171|slim|b|0|bl',
  'Bruno Fernandes': 'buzz|sh|179|normal|w|1|br',
  'Bruno Guimarães': 'curly|sh|182|normal|b|1|br',
  'Cristian Romero': 'short|sh|185|strong|b|1|k',
  'Frenkie de Jong': 'short|n|180|normal|w|0|lb',
  'Manuel Neuer': 'short|s|193|normal|k|0|lb',
  'Luis Díaz': 'short|s|180|normal|y|2|k',
  'Michael Olise': 'short|n|184|slim|b|2|k',
  'Nuno Mendes': 'short|n|176|slim|k|3|k',
  'Alessandro Bastoni': 'short|s|190|normal|b|0|br',
  'Hakan Çalhanoğlu': 'short|sh|178|normal|k|1|k',
  'Diogo Costa': 'short|s|186|normal|y|0|br',
  'Ryan Gravenberch': 'crop|n|190|slim|b|3|k',
  'Alexis Mac Allister': 'short|s|174|normal|y|1|br',
  'Dominik Szoboszlai': 'short|s|186|normal|r|0|br',
  'Joško Gvardiol': 'short|s|185|normal|w|0|br',
  'Éder Militão': 'buzz|s|186|strong|y|3|k',
  'Antonio Rüdiger': 'short|sh|190|strong|k|3|k',
  'Rodrygo': 'short|n|174|slim|g|2|k',
  'Serhou Guirassy': 'short|s|187|strong|k|3|k',
  'Marquinhos': 'short|s|183|normal|k|3|k',
  'João Neves': 'short|n|174|slim|y|1|k',
  'Désiré Doué': 'crop|n|181|slim|o|3|k',
  'Yann Sommer': 'short|s|183|normal|y|0|br',
  'Federico Dimarco': 'short|s|175|slim|w|1|k',
  'Rafael Leão': 'braids|s|188|slim|r|3|k',
  'Scott McTominay': 'short|s|191|strong|b|0|br',
  // ---- more PL ----
  'Trent Alexander-Arnold': 'short|s|180|slim|g|1|k',
  'Reece James': 'short|n|182|normal|b|1|k',
  'Enzo Fernández': 'short|s|178|normal|w|1|k',
  'Marc Guéhi': 'buzz|n|182|normal|b|3|k',
  'Jordan Pickford': 'short|s|185|normal|g|0|br',
  'Ibrahima Konaté': 'short|s|194|strong|w|3|k',
  'Sandro Tonali': 'short|s|181|normal|w|0|k',
  'Micky van de Ven': 'short|s|193|slim|w+gd|0|lb',
  'Andrew Robertson': 'short|s|178|slim|b|0|br',
  'Cody Gakpo': 'short|n|189|normal|k+o|2|k',
  'Morgan Rogers': 'short|n|187|normal|y|3|k',
  'Ollie Watkins': 'short|s|180|normal|p|2|k',
  'Marcus Rashford': 'short|s|180|slim|r|3|k',
  'Anthony Gordon': 'short|n|182|slim|b|0|br',
  'Jérémy Doku': 'crop|n|171|slim|o|3|k',
  'Matheus Cunha': 'short|s|184|normal|y|1|br',
  'Rayan Cherki': 'curly|n|177|slim|b|1|k',
  'Tijjani Reijnders': 'short|n|185|normal|b|2|k',
  'Savinho': 'curly|n|176|slim|y|2|k',
  'Jack Grealish': 'short|n|180|normal|b|0|br',
  'Marc Cucurella': 'curly|n|172|normal|w|0|br',
  'Estêvão': 'short|n|176|slim|y|1|k',
  'Christopher Nkunku': 'short|n|175|normal|b|3|k',
  'Pedro Neto': 'short|n|174|slim|y|0|br',
  'Jamie Gittens': 'curly|n|175|slim|g|3|k',
  'Levi Colwill': 'short|n|187|normal|k|1|br',
  'James Maddison': 'short|s|175|slim|b|0|br',
  'Dejan Kulusevski': 'short|sh|186|normal|b|0|lb',
  'Dominic Solanke': 'short|s|187|strong|y|3|k',
  'Lisandro Martínez': 'slick|s|175|strong|w|1|k',
  'Casemiro': 'short|sh|185|strong|k|1|k',
  'Harry Maguire': 'short|s|194|strong|w|0|br',
  'Luke Shaw': 'short|n|185|normal|b|0|br',
  'Benjamin Šeško': 'short|n|195|slim|y|0|br',
  'Bryan Mbeumo': 'crop|n|171|slim|b|3|k',
  'Amad Diallo': 'short|n|175|slim|o|3|k',
  'Joelinton': 'short|sh|186|strong|w|1|k',
  'Nick Woltemade': 'short|n|197|normal|y|0|lb',
  'Morgan Gibbs-White': 'short|n|177|slim|y|3|k',
  'John McGinn': 'short|sh|178|normal|w|0|br',
  'Amadou Onana': 'short|n|190|strong|y|3|k',
  'Jean-Philippe Mateta': 'short|s|192|strong|b|2|k',
  'Romelu Lukaku': 'short|sh|190|strong|b|3|k',
  'Granit Xhaka': 'short|sh|186|strong|b|0|br',
  'Mohammed Kudus': 'short|s|177|normal|y|3|k',
  'Antoine Semenyo': 'short|n|185|strong|b|3|k',
  'Dean Huijsen': 'short|n|197|normal|w|0|lb',
  'Kaoru Mitoma': 'short|n|178|slim|b|0|k',
  'Pau Cubarsí': 'short|n|184|slim|y|0|br',
  // ---- more UCL ----
  'Antoine Griezmann': 'short|s|176|normal|b|0|lb',
  'Luka Modrić': 'short|n|172|slim|k|0|lb',
  'Eduardo Camavinga': 'crop|n|182|slim|y|3|k',
  'Aurélien Tchouaméni': 'short|n|187|strong|w|3|k',
  'Ferland Mendy': 'buzz|n|178|normal|k|3|k',
  'Arda Güler': 'short|n|176|slim|g|1|br',
  'Dani Olmo': 'short|s|179|normal|b|0|br',
  'Ferran Torres': 'short|s|184|normal|y|0|k',
  'Gavi': 'crop|n|173|normal|y|0|br',
  'Alejandro Balde': 'short|n|175|slim|y|2|k',
  'Ronald Araújo': 'buzz|sh|188|strong|b|2|k',
  'Alphonso Davies': 'short|n|183|slim|g|3|k',
  'Dayot Upamecano': 'short|n|186|strong|b|3|k',
  'Leon Goretzka': 'short|s|189|strong|w|0|br',
  'Serge Gnabry': 'short|s|176|slim|y|3|k',
  'Nicolas Jackson': 'short|n|186|normal|g|3|k',
  'Warren Zaïre-Emery': 'short|n|178|normal|b|3|k',
  'Bradley Barcola': 'short|n|182|slim|y|3|k',
  'Gonçalo Ramos': 'short|s|185|normal|b|0|br',
  'Marcus Thuram': 'short|s|192|strong|b|3|k',
  'Denzel Dumfries': 'crop|s|188|strong|w|3|k',
  'Fikayo Tomori': 'crop|n|185|normal|k|3|k',
  'Christian Pulisic': 'short|s|177|slim|y|1|br',
  'Brahim Díaz': 'short|s|171|slim|y|2|k',
  'Julian Brandt': 'short|s|185|slim|b|0|br',
  'Niklas Süle': 'short|sh|195|strong|y|0|k',
  'Rasmus Højlund': 'short|n|191|normal|w|0|lb',
  'André-Frank Zambo Anguissa': 'buzz|n|184|strong|b|4|k',
  'Stanislav Lobotka': 'short|n|170|slim|w|0|br',
  'Dušan Vlahović': 'buzz|s|190|strong|k+gd|0|k',
  'Kenan Yıldız': 'short|n|186|slim|y|1|k',
  'Ángel Di María': 'short|s|180|slim|w|0|br',
  'Vangelis Pavlidis': 'short|s|186|normal|b|0|br',
  'Son Heung-min': 'short|n|183|normal|r|1|k',
  'Neymar': 'short|sh|175|slim|y|1|k',
  'Wojciech Szczęsny': 'short|s|196|normal|y|0|br',
  'Jonathan David': 'short|s|181|normal|b|3|k',
  'Omar Marmoush': 'short|sh|183|normal|y|1|k',
  'Hugo Ekitiké': 'short|n|190|slim|b|2|k',
  'Matthijs de Ligt': 'short|s|189|strong|b|0|bl',
  'Jules Koundé': 'short|s|178|normal|b|3|k',
  'Jonathan Tah': 'short|s|195|strong|b|0|br',
  'Michele Di Gregorio': 'short|s|187|normal|y|0|k',
  'Caoimhín Kelleher': 'short|s|188|normal|y|0|br',
  'Jarrod Bowen': 'short|s|175|normal|y|0|br',
  'Wesley Fofana': 'short|n|186|normal|b|3|k',
  'Dani Carvajal': 'short|s|173|normal|w|0|k',
  'Lucas Paquetá': 'short|s|180|normal|b|1|k',
  'Xavi Simons': 'curly|n|179|slim|y|3|k',
};

const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
const colour = (map, c) => map[c] || (/^#/.test(c) ? c : undefined);

function parse(s) {
  const [hs, bd, h, b, boots, skin, hair, bc] = s.split('|'), o = {};
  if (hs) o.hs = hs;
  if (bd) o.beard = BEARD[bd] || bd;
  if (h) o.h = +h;
  if (b) o.b = b;
  if (boots) { const [a, a2] = boots.split('+'); o.boots = colour(BC, a); if (a2) o.boots2 = colour(BC, a2); }
  if (skin !== undefined && skin !== '') o.skin = +skin;
  if (hair) o.hair = colour(HC, hair);
  if (bc) o.bc = colour(HC, bc);
  return o;
}

// compact string table -> object table keyed by player name (partial look objects)
export const LOOKS = Object.fromEntries(Object.entries(RAW).map(([n, s]) => [n, parse(s)]));

const HEIGHT = { GK: 190, CB: 188, CDM: 183, CM: 180, CAM: 177, LB: 177, RB: 177, LWB: 177, RWB: 177, LM: 175, RM: 175, LW: 175, RW: 175, ST: 183, CF: 182 };
const pick = (arr, h, salt) => arr[(h >>> salt) % arr.length];

function defaults(p) {
  const h = hash(p.name || p.id || 'x'), skin = Math.max(0, Math.min(4, p.skin | 0));
  const dark = skin >= 3;
  // plausible hair styles for the skin tone (children-friendly: mostly neat short cuts)
  const styles = dark ? ['buzz', 'short', 'crop', 'short', 'curly', 'braids', 'bald', 'buzz'] : ['short', 'short', 'crop', 'quiff', 'slick', 'short', 'buzz', 'curly'];
  const beard = pick(['none', 'none', 'none', 'stubble', 'stubble', 'short', 'none', 'goatee'], h, 5);
  const baseH = (HEIGHT[p.pos] || 180) + ((h >>> 9) % 7) - 3;
  const phy = p.phy || 70, b = phy >= 80 ? 'strong' : phy <= 62 ? 'slim' : 'normal';
  const hair = p.hair || '#1a1a1a';
  return {
    skin, hair, hs: pick(styles, h, 2), beard, bc: hair,
    h: Math.max(165, Math.min(200, baseH)), b,
    boots: pick(Object.values(BC), h, 7),
  };
}

// full look object for a player (all schema fields, plain JSON)
export function lookFor(p) {
  const d = defaults(p), o = LOOKS[p.name] || {};
  const l = { ...d, ...o };
  if (!o.bc) l.bc = l.hair; // beard follows the (possibly corrected) hair colour
  if (l.hs === 'bald' && !o.hair) l.hair = d.hair;
  l.skin = Math.max(0, Math.min(4, l.skin | 0));
  l.h = Math.max(165, Math.min(200, l.h));
  return l;
}
