/* 4pchess.net chess puzzles: theme and opening names.
 * Offered under the GNU General Public License, version 3 (GPL-3.0).
 * Source: https://github.com/FreyjaNellora/4pchess.net
 *
 * Theme keys and names follow Lichess's puzzle themes, plus tags computed
 * for this site's library: exact mate lengths (mateIn1 to mateIn6, and
 * mateIn7plus), queenSacrifice and matingNet. Note that here mateIn5 means
 * exactly five moves (on Lichess it means five or more). The one-line
 * descriptions are written for this page. Only themes that the library
 * holds are offered.
 */

/* [key, name, description] in groups. */
export const THEME_GROUPS = [
  { name: "Recommended", themes: [
    ["mix", "Healthy mix", "Puzzles from every stage of the game, mixed together, as in real games."],
  ] },
  { name: "Checkmates by length", themes: [
    ["mateIn1", "Mate in 1", "Checkmate in one move."],
    ["mateIn2", "Mate in 2", "Checkmate in exactly two moves."],
    ["mateIn3", "Mate in 3", "Checkmate in exactly three moves."],
    ["mateIn4", "Mate in 4", "Checkmate in exactly four moves."],
    ["mateIn5", "Mate in 5", "Checkmate in exactly five moves."],
    ["mateIn6", "Mate in 6", "Checkmate in exactly six moves."],
    ["mateIn7plus", "Mate in 7 or more", "A long forced mate of seven moves or more."],
    ["mate", "Any checkmate", "Win the game by checkmate, in any number of moves."],
  ] },
  { name: "Sacrifices and mating nets", themes: [
    ["queenSacrifice", "Queen sacrifice", "Give up your queen for good: what it opens up is worth more than the queen."],
    ["matingNet", "Mating net", "A forced mate where at least one of your moves is not a check: you close the net, then mate."],
    ["sacrifice", "Sacrifice", "Give up material now to win more back after forced moves."],
  ] },
  { name: "Motifs", themes: [
    ["advancedPawn", "Advanced pawn", "One of your pawns is far up the board, perhaps close to promoting."],
    ["attackingF2F7", "Attacking f2 or f7", "An attack aimed at the weak pawn on f2 or f7."],
    ["capturingDefender", "Capture the defender", "Take a piece that guards another, so the other piece can be won next."],
    ["discoveredAttack", "Discovered attack", "Move a piece out of the way to uncover an attack by a long-range piece behind it."],
    ["doubleCheck", "Double check", "Give check with two pieces at once, so only a king move can answer it."],
    ["exposedKing", "Exposed king", "The opponent's king has few defenders, which often leads to mate."],
    ["fork", "Fork", "One piece attacks two or more opposing pieces at the same time."],
    ["hangingPiece", "Hanging piece", "An opposing piece is not defended well enough and can be taken."],
    ["kingsideAttack", "Kingside attack", "Attack a king that has castled on the king's side."],
    ["pin", "Pin", "A piece cannot move without exposing a more valuable piece behind it."],
    ["queensideAttack", "Queenside attack", "Attack a king that has castled on the queen's side."],
    ["skewer", "Skewer", "Attack a valuable piece so that it moves away and exposes a piece behind it: a pin in reverse."],
    ["trappedPiece", "Trapped piece", "A piece has no safe square left and will be lost."],
  ] },
  { name: "Advanced", themes: [
    ["attraction", "Attraction (decoy)", "Lure an opposing piece onto a square where a follow-up tactic works."],
    ["clearance", "Clearance", "Clear a square, file or diagonal, often with a threat, for a follow-up idea."],
    ["collinearMove", "Collinear move", "Two pieces face each other on a line, and one slides along that line without taking."],
    ["discoveredCheck", "Discovered check", "Move a piece to uncover a check from the piece behind it."],
    ["defensiveMove", "Defensive move", "Find the exact move or moves that stop you losing material or your advantage."],
    ["deflection", "Deflection", "Draw an opposing piece away from a job it is doing, such as guarding a square."],
    ["interference", "Interference", "Put a piece between two opposing pieces to cut the line that links them."],
    ["intermezzo", "In-between move", "Before the expected move, play an in-between move with a threat that must be answered."],
    ["quietMove", "Quiet move", "A move with no check, capture or direct threat that sets up a threat that cannot be stopped."],
    ["xRayAttack", "X-ray attack", "A piece attacks or defends a square through an opposing piece."],
    ["zugzwang", "Zugzwang", "The opponent has to move, and every move makes their position worse."],
  ] },
  { name: "Mate patterns", themes: [
    ["backRankMate", "Back rank mate", "Mate on the back rank, where the king is boxed in by its own pieces."],
    ["smotheredMate", "Smothered mate", "A knight gives mate to a king that is boxed in by its own pieces."],
    ["anastasiaMate", "Anastasia's mate", "A knight and a rook or queen trap the king between the edge of the board and one of its own pieces."],
    ["arabianMate", "Arabian mate", "A knight and a rook trap the king in a corner."],
    ["balestraMate", "Balestra mate", "A bishop gives mate while a queen covers the other escape squares."],
    ["blindSwineMate", "Blind Swine mate", "Two rooks mate a king that is boxed into a two-by-two area."],
    ["bodenMate", "Boden's mate", "Two bishops on crossing diagonals mate a king hemmed in by its own pieces."],
    ["cornerMate", "Corner mate", "A rook or queen keeps the king in the corner and a knight gives mate."],
    ["doubleBishopMate", "Double bishop mate", "Two bishops on neighbouring diagonals mate a king hemmed in by its own pieces."],
    ["dovetailMate", "Dovetail mate", "A queen right next to the king gives mate; its last two escape squares are blocked by its own pieces."],
    ["epauletteMate", "Epaulette mate", "The king's two side squares are filled by its own pieces, so a check along the line is mate."],
    ["hookMate", "Hook mate", "A rook, knight and pawn mate the king, with one of its own pawns blocking the way out."],
    ["killBoxMate", "Kill box mate", "A rook beside the king, backed by a queen, traps it inside a three-by-three box."],
    ["pillsburysMate", "Pillsbury's mate", "A rook gives mate while a bishop helps hold the king in place."],
    ["morphysMate", "Morphy's mate", "A bishop gives mate while a rook helps hold the king in place."],
    ["operaMate", "Opera mate", "A rook gives check, protected by a bishop, and it is mate."],
    ["swallowstailMate", "Swallow's tail mate", "A mate whose pieces form a V shape around the king, like a swallow's tail."],
    ["triangleMate", "Triangle mate", "A queen and a rook one square from the king, on one line with a gap between them, form a mating triangle."],
    ["vukovicMate", "Vuković mate", "A rook gives mate, backed by a third piece, while a knight covers the king's escape squares."],
  ] },
  { name: "Special moves", themes: [
    ["castling", "Castling", "Castle to bring the king to safety and the rook into play."],
    ["enPassant", "En passant", "Use the en passant rule: a pawn takes an enemy pawn that has just moved two squares past it."],
    ["promotion", "Promotion", "Promote a pawn to a queen, rook, bishop or knight."],
    ["underPromotion", "Underpromotion", "Promote a pawn to a knight, bishop or rook instead of a queen."],
  ] },
  { name: "Phases", themes: [
    ["opening", "Opening", "A tactic in the first phase of the game."],
    ["middlegame", "Middlegame", "A tactic in the middle phase of the game."],
    ["endgame", "Endgame", "A tactic in the last phase of the game."],
    ["pawnEndgame", "Pawn endgame", "An endgame with only pawns left."],
    ["rookEndgame", "Rook endgame", "An endgame with only rooks and pawns left."],
    ["queenEndgame", "Queen endgame", "An endgame with only queens and pawns left."],
    ["queenRookEndgame", "Queen and Rook", "An endgame with only queens, rooks and pawns left."],
    ["bishopEndgame", "Bishop endgame", "An endgame with only bishops and pawns left."],
    ["knightEndgame", "Knight endgame", "An endgame with only knights and pawns left."],
  ] },
  { name: "Goals", themes: [
    ["equality", "Equality", "Save a losing position and reach a draw or a level game."],
    ["advantage", "Advantage", "Take your chance to win a clear advantage."],
    ["crushing", "Crushing", "Punish the opponent's blunder and win by a wide margin."],
  ] },
  { name: "Lengths", themes: [
    ["oneMove", "One-move puzzle", "The puzzle is a single move."],
    ["short", "Short puzzle", "Two moves to win."],
    ["long", "Long puzzle", "Three moves to win."],
    ["veryLong", "Very long puzzle", "Four moves or more to win."],
  ] },
  { name: "Origin", themes: [
    ["master", "Master games", "Puzzles from games played by titled players."],
    ["masterVsMaster", "Master vs Master games", "Puzzles from games between two titled players."],
    ["superGM", "Super GM games", "Puzzles from games played by the world's best players."],
  ] },
];

/* Lookup: key -> { name, description, group } */
export const THEMES = new Map();
for (const group of THEME_GROUPS) {
  for (const [key, name, description] of group.themes) {
    if (!THEMES.has(key)) THEMES.set(key, { name, description, group: group.name });
  }
}

/* Display name of an opening family key, e.g. "Kings_Indian_Attack_with_e6"
 * -> "King's Indian Attack, with e6". Names known from Lichess come first. */
const OPENING_NAMES = new Map();
export function openingName(key) {
  if (OPENING_NAMES.has(key)) return OPENING_NAMES.get(key);
  return String(key)
    .replace(/_/g, " ")
    .replace(/\b(King|Queen|Bishop|Petrov|Anderssen|Gedult)s\b/g, "$1's")
    .replace(/\bVant\b/g, "Van't")
    .replace(/ with /g, ", with ");
}

/* Lichess's names for opening families: [key, name, puzzle count on Lichess]. */
export const OPENINGS = [
  ["Sicilian_Defense", "Sicilian Defense", 207684],
  ["French_Defense", "French Defense", 88731],
  ["Queens_Pawn_Game", "Queen's Pawn Game", 80794],
  ["Italian_Game", "Italian Game", 76300],
  ["Caro-Kann_Defense", "Caro-Kann Defense", 75043],
  ["Scandinavian_Defense", "Scandinavian Defense", 58778],
  ["Queens_Gambit_Declined", "Queen's Gambit Declined", 50395],
  ["English_Opening", "English Opening", 42521],
  ["Ruy_Lopez", "Ruy Lopez", 40856],
  ["Scotch_Game", "Scotch Game", 38110],
  ["Indian_Defense", "Indian Defense", 36808],
  ["Philidor_Defense", "Philidor Defense", 25574],
  ["Kings_Gambit_Accepted", "King's Gambit Accepted", 20764],
  ["Zukertort_Opening", "Zukertort Opening", 20189],
  ["Four_Knights_Game", "Four Knights Game", 20186],
  ["Modern_Defense", "Modern Defense", 19662],
  ["Pirc_Defense", "Pirc Defense", 19158],
  ["Vienna_Game", "Vienna Game", 18729],
  ["Bishops_Opening", "Bishop's Opening", 18503],
  ["Slav_Defense", "Slav Defense", 17870],
  ["Kings_Pawn_Game", "King's Pawn Game", 17234],
  ["Queens_Gambit_Accepted", "Queen's Gambit Accepted", 13921],
  ["Benoni_Defense", "Benoni Defense", 13034],
  ["Nimzowitsch_Defense", "Nimzowitsch Defense", 12689],
  ["Nimzo-Larsen_Attack", "Nimzo-Larsen Attack", 12457],
  ["Kings_Indian_Defense", "King's Indian Defense", 11890],
  ["Alekhine_Defense", "Alekhine Defense", 11860],
  ["Horwitz_Defense", "Horwitz Defense", 10748],
  ["Kings_Gambit_Declined", "King's Gambit Declined", 10573],
  ["Englund_Gambit", "Englund Gambit", 10483],
  ["Owen_Defense", "Owen Defense", 10421],
  ["Bird_Opening", "Bird Opening", 10080],
  ["Dutch_Defense", "Dutch Defense", 9207],
  ["Petrovs_Defense", "Petrov's Defense", 8530],
  ["Nimzo-Indian_Defense", "Nimzo-Indian Defense", 7978],
  ["Vant_Kruijs_Opening", "Van't Kruijs Opening", 7434],
  ["Semi-Slav_Defense", "Semi-Slav Defense", 7121],
  ["Center_Game", "Center Game", 7084],
  ["Hungarian_Opening", "Hungarian Opening", 6157],
  ["Elephant_Gambit", "Elephant Gambit", 5714],
  ["Ponziani_Opening", "Ponziani Opening", 5564],
  ["Three_Knights_Opening", "Three Knights Opening", 5445],
  ["Blackmar-Diemer_Gambit", "Blackmar-Diemer Gambit", 4902],
  ["Polish_Opening", "Polish Opening", 4758],
  ["Rapport-Jobava_System", "Rapport-Jobava System", 4740],
  ["Rat_Defense", "Rat Defense", 4506],
  ["English_Defense", "English Defense", 4352],
  ["Trompowsky_Attack", "Trompowsky Attack", 4288],
  ["Grunfeld_Defense", "Grünfeld Defense", 4248],
  ["Kings_Indian_Attack", "King's Indian Attack", 4161],
  ["Kings_Gambit", "King's Gambit", 4049],
  ["Grob_Opening", "Grob Opening", 3617],
  ["Danish_Gambit_Accepted", "Danish Gambit Accepted", 3616],
  ["Danish_Gambit", "Danish Gambit", 3471],
  ["Van_Geet_Opening", "Van Geet Opening", 2909],
  ["Kings_Knight_Opening", "King's Knight Opening", 2522],
  ["Old_Indian_Defense", "Old Indian Defense", 2490],
  ["Englund_Gambit_Declined", "Englund Gambit Declined", 2476],
  ["Tarrasch_Defense", "Tarrasch Defense", 2414],
  ["Reti_Opening", "Réti Opening", 2393],
  ["Blackmar-Diemer_Gambit_Accepted", "Blackmar-Diemer Gambit Accepted", 2392],
  ["Catalan_Opening", "Catalan Opening", 2237],
  ["Mieses_Opening", "Mieses Opening", 2080],
  ["Queens_Indian_Defense", "Queen's Indian Defense", 1760],
  ["London_System", "London System", 1633],
  ["Latvian_Gambit", "Latvian Gambit", 1567],
  ["St_George_Defense", "St. George Defense", 1468],
  ["Torre_Attack", "Torre Attack", 1432],
  ["Czech_Defense", "Czech Defense", 1412],
  ["Mikenas_Defense", "Mikenas Defense", 1400],
  ["Saragossa_Opening", "Saragossa Opening", 1373],
  ["Duras_Gambit", "Duras Gambit", 1369],
  ["East_Indian_Defense", "East Indian Defense", 1149],
  ["Richter-Veresov_Attack", "Richter-Veresov Attack", 1116],
  ["Latvian_Gambit_Accepted", "Latvian Gambit Accepted", 1091],
  ["Vienna_Gambit_with_Max_Lange_Defense", "Vienna Gambit, with Max Lange Defense", 1040],
  ["Benko_Gambit", "Benko Gambit", 940],
  ["Blackmar-Diemer_Gambit_Declined", "Blackmar-Diemer Gambit Declined", 832],
  ["Yusupov-Rubinstein_System", "Yusupov-Rubinstein System", 796],
  ["Danish_Gambit_Declined", "Danish Gambit Declined", 734],
  ["Bogo-Indian_Defense", "Bogo-Indian Defense", 732],
  ["Borg_Defense", "Borg Defense", 727],
  ["Neo-Grunfeld_Defense", "Neo-Grünfeld Defense", 703],
  ["Benko_Gambit_Accepted", "Benko Gambit Accepted", 688],
  ["Anderssens_Opening", "Anderssen's Opening", 671],
  ["Pterodactyl_Defense", "Pterodactyl Defense", 667],
  ["Kadas_Opening", "Kádas Opening", 639],
  ["Kings_Pawn_Opening", "King's Pawn Opening", 524],
  ["Rapport-Jobava_System_with_e6", "Rapport-Jobava System, with e6", 522],
  ["Polish_Defense", "Polish Defense", 521],
  ["Lion_Defense", "Lion Defense", 519],
  ["Slav_Indian", "Slav Indian", 512],
  ["Queens_Gambit", "Queen's Gambit", 481],
  ["Barnes_Opening", "Barnes Opening", 457],
  ["Mexican_Defense", "Mexican Defense", 441],
  ["Queens_Indian_Accelerated", "Queen's Indian Accelerated", 421],
  ["Ware_Opening", "Ware Opening", 408],
  ["Canard_Opening", "Canard Opening", 379],
  ["Blumenfeld_Countergambit", "Blumenfeld Countergambit", 368],
  ["Rubinstein_Opening", "Rubinstein Opening", 364],
  ["Ware_Defense", "Ware Defense", 358],
  ["Goldsmith_Defense", "Goldsmith Defense", 333],
  ["Clemenz_Opening", "Clemenz Opening", 313],
  ["Pseudo_Queens_Indian_Defense", "Pseudo Queen's Indian Defense", 304],
  ["Barnes_Defense", "Barnes Defense", 285],
  ["Paleface_Attack", "Paleface Attack", 283],
  ["Carr_Defense", "Carr Defense", 270],
  ["Kangaroo_Defense", "Kangaroo Defense", 246],
  ["Portuguese_Opening", "Portuguese Opening", 219],
  ["Wade_Defense", "Wade Defense", 197],
  ["Gunderam_Defense", "Gunderam Defense", 194],
  ["Benko_Gambit_Declined", "Benko Gambit Declined", 171],
  ["Amar_Opening", "Amar Opening", 146],
  ["Amazon_Attack", "Amazon Attack", 133],
  ["Lasker_Simul_Special", "Lasker Simul Special", 127],
  ["Semi-Slav_Defense_Accepted", "Semi-Slav Defense Accepted", 99],
  ["Center_Game_Accepted", "Center Game Accepted", 97],
  ["Sodium_Attack", "Sodium Attack", 90],
  ["Robatsch_Defense", "Robatsch Defense", 89],
  ["Hippopotamus_Defense", "Hippopotamus Defense", 77],
  ["Fried_Fox_Defense", "Fried Fox Defense", 71],
];

for (const [key, name] of OPENINGS) OPENING_NAMES.set(key, name);
