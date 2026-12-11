/* 4pchess.net chess puzzles: lessons, from beginner to advanced.
 * Offered under the GNU General Public License, version 3 (GPL-3.0).
 * Source: https://github.com/FreyjaNellora/4pchess.net
 *
 * The explanations are written for this site. Each lesson's three examples
 * are puzzles from the library's easiest bands for that theme, given as
 * "theme/band/id"; the move-by-move comments are made from the moves
 * themselves when an example is opened (commentary.js).
 */

export const LEVELS = ["Beginner", "Intermediate", "Advanced"];

export const LESSONS = [
  /* ---------------------------------------------------------------- Beginner */
  {
    id: "mate-in-1", level: "Beginner", title: "Mate in 1",
    intro: [
      "Checkmate ends the game: the king is in check and has no way out. It cannot step to a safe square, nothing can block the check, and the checking piece cannot be taken.",
      "A mate in 1 means one move finishes the game. These are the first patterns worth knowing by heart, because they come up again and again inside longer attacks.",
    ],
    spot: [
      "Look at the enemy king first and count its free squares. A king hemmed in by its own pawns is a warning sign.",
      "Try every check, even ones that look silly, such as a queen landing right next to the king.",
      "Ask of each check: can the king move, can something block, can the checker be taken? Three noes is mate.",
    ],
    examples: ["mateIn1/300/cfxZa", "mateIn1/300/FaGVC", "mateIn1/300/gQd1K"],
    practice: [["mateIn1", "Practice mate in 1"]],
  },
  {
    id: "hanging-piece", level: "Beginner", title: "Hanging pieces",
    intro: [
      "A hanging piece is one that can be taken for free, because nothing defends it, or not enough pieces do.",
      "Most games between club players are decided by pieces left hanging. Taking them, and not leaving your own, is the fastest way to win more games.",
    ],
    spot: [
      "After every move by your opponent, ask: what does it attack, and what did it stop defending?",
      "Check each enemy piece: how many of your pieces attack it, and how many of theirs defend it?",
      "A piece that just gave check is often unprotected: see whether you can simply take it.",
    ],
    examples: ["hangingPiece/400/zPSfF", "hangingPiece/500/Mv3Z6", "hangingPiece/500/gT1oC"],
    practice: [["hangingPiece", "Practice hanging pieces"]],
  },
  {
    id: "fork", level: "Beginner", title: "Forks",
    intro: [
      "A fork is one piece attacking two or more enemy pieces at once. The opponent can usually save only one of them.",
      "Knights are famous for forks because they jump in an odd shape that is easy to miss, but every piece can fork, even a pawn or the king.",
      "A fork with check is the strongest kind: the king must answer the check first, and the other piece falls.",
    ],
    spot: [
      "Look for two enemy pieces that are not defended, or a king and a loose piece, a knight's jump or a straight line apart.",
      "Look for a square from which one of your pieces would attack both, and check that it is safe to go there.",
      "Royal forks (king and queen) are worth checking for every time the king and queen stand near each other.",
    ],
    examples: ["fork/400/YkFDS", "fork/400/d58dk", "fork/400/ykFze"],
    practice: [["fork", "Practice forks"]],
  },
  {
    id: "back-rank", level: "Beginner", title: "Back-rank mate",
    intro: [
      "A back-rank mate happens when a king sits on its first rank behind its own pawns, and a rook or queen gives check along that rank. The pawns that shelter the king also lock it in.",
      "It is one of the most common ways games end, at every level.",
    ],
    spot: [
      "An enemy king on its back rank with three pawns in front of it and no escape square is a target.",
      "Count who controls the back rank: if your rook or queen can reach it and the defenders cannot cover it, it may be mate.",
      "Defenders on the back rank can sometimes be removed or lured away first.",
    ],
    examples: ["backRankMate/300/TKRyZ", "backRankMate/300/AaweX", "backRankMate/300/O91Ys"],
    practice: [["backRankMate", "Practice back-rank mates"]],
  },
  {
    id: "mate-in-2", level: "Beginner", title: "Mate in 2",
    intro: [
      "A mate in 2 is a move that forces mate on the next move, whatever the opponent replies.",
      "The first move is usually a check, a capture or a sacrifice that takes away the king's last escape or pulls a defender away.",
    ],
    spot: [
      "First find the mating pattern you want to end with, then look for the move that makes it possible.",
      "Checks that leave the opponent only one or two replies are easiest to calculate: follow each reply to the end.",
      "If the opponent can block with a piece, ask whether you can then take that piece with mate.",
    ],
    examples: ["mateIn2/300/yL99K", "mateIn2/300/QItTp", "mateIn2/300/k2YJ6"],
    practice: [["mateIn2", "Practice mate in 2"]],
  },
  {
    id: "pin", level: "Beginner", title: "Pins",
    intro: [
      "A pin is an attack on a piece that cannot move without exposing a more valuable piece behind it.",
      "If the piece behind is the king, the pinned piece may not move at all; that is an absolute pin. Otherwise moving it is allowed but costly.",
      "A pinned piece is a weak piece: attack it again, and it often cannot be saved.",
    ],
    spot: [
      "Look for two enemy pieces on the same line (file, rank or diagonal), with the more valuable one behind.",
      "Bishops, rooks and queens make pins. Ask which of your long-range pieces could reach that line.",
      "Once a piece is pinned, pile up on it: attack it with more pieces than defend it.",
    ],
    examples: ["pin/500/HumKS", "pin/500/QI576", "pin/500/EDPSc"],
    practice: [["pin", "Practice pins"]],
  },
  {
    id: "skewer", level: "Beginner", title: "Skewers",
    intro: [
      "A skewer is a pin turned around: you attack a valuable piece, it has to move, and the piece behind it is lost.",
      "Skewers with check are the most common: the king must step aside, and the rook or queen behind it falls.",
    ],
    spot: [
      "Look for a king or queen with another enemy piece behind it on the same line.",
      "Rooks and queens skewer along ranks and files, bishops and queens along diagonals.",
      "In endgames with rooks, watch for checks from the side or from behind that line up the king with a rook.",
    ],
    examples: ["skewer/500/SBhfg", "skewer/500/PtM9o", "skewer/500/c1nk6"],
    practice: [["skewer", "Practice skewers"]],
  },
  {
    id: "promotion", level: "Beginner", title: "Promotion",
    intro: [
      "A pawn that reaches the last rank turns into a queen, rook, bishop or knight. Almost always it becomes a queen, the strongest piece.",
      "Pawns that are close to promoting are worth a lot: the opponent often has to give up a piece to stop them.",
    ],
    spot: [
      "Count how many moves your pawn needs to promote, and whether anything can stop it in time.",
      "Look for a way to remove or distract the one piece guarding the promotion square.",
      "Promoting with check, or with mate, is the best of all.",
    ],
    examples: ["promotion/400/KwcU1", "promotion/400/7tkr8", "promotion/400/fKGzz"],
    practice: [["promotion", "Practice promotion"]],
  },
  {
    id: "en-passant", level: "Beginner", title: "En passant",
    intro: [
      "En passant is a special pawn capture. When a pawn moves two squares from its starting square and lands right beside one of your pawns, your pawn may take it as if it had moved only one square.",
      "You may do this only on the very next move; after that the chance is gone.",
    ],
    spot: [
      "When an enemy pawn has just made a two-square move next to your pawn on your fifth rank (fourth rank for Black), en passant is possible.",
      "En passant can open a line, create a passed pawn, or even give mate.",
      "It is easy to forget, so check for it whenever a pawn jumps two squares.",
    ],
    examples: ["enPassant/1100/CNBVg", "enPassant/1100/Zo8Q9", "enPassant/1100/YeFwm"],
    practice: [["enPassant", "Practice en passant"]],
  },
  {
    id: "pawn-endgame", level: "Beginner", title: "Pawn endgames",
    intro: [
      "With only kings and pawns left, every tempo counts. The king becomes a fighting piece and must be active.",
      "Key ideas: a passed pawn that the enemy king cannot catch, a king that marches in to eat pawns, and the race to promote first.",
    ],
    spot: [
      "Count moves: how many does your pawn need to promote, and how many does the enemy king need to catch it?",
      "Bring your king forward. A king in front of its pawns is usually winning.",
      "Trading the last pieces into a pawn endgame is good when your king is the more active one.",
    ],
    examples: ["pawnEndgame/400/1AYLA", "pawnEndgame/400/j2eKs", "pawnEndgame/400/Fzqzi"],
    practice: [["pawnEndgame", "Practice pawn endgames"]],
  },

  /* ---------------------------------------------------------------- Intermediate */
  {
    id: "discovered", level: "Intermediate", title: "Discovered attacks",
    intro: [
      "A discovered attack happens when one piece moves out of the way and uncovers an attack by a long-range piece behind it.",
      "The moving piece is free to make its own threat at the same time, so the opponent faces two threats in one move. If the uncovered attack is a check, it is called a discovered check.",
    ],
    spot: [
      "Look for your own piece standing between your rook, bishop or queen and an enemy piece or king.",
      "Ask where that blocking piece could go with a threat of its own: a capture, a check or an attack on another piece.",
      "Be wary when your opponent has such a battery aimed at your king or queen.",
    ],
    examples: ["discoveredAttack/500/LvYTZ", "discoveredAttack/500/ucWqH", "discoveredAttack/500/RupYX"],
    practice: [["discoveredAttack", "Practice discovered attacks"]],
  },
  {
    id: "double-check", level: "Intermediate", title: "Double check",
    intro: [
      "A double check is a discovered check where the piece that moves also gives check. Two pieces check the king at once.",
      "You cannot block two checks or take two pieces in one move, so the king must move. If it cannot, it is mate, even when each checking piece could be taken on its own.",
    ],
    spot: [
      "Look for a discovered check where the moving piece can also land on a checking square.",
      "Because only a king move answers it, your checking pieces can stand on squares where they could normally be taken.",
      "When the enemy king has few free squares, a double check is often mate.",
    ],
    examples: ["doubleCheck/500/lJv5r", "doubleCheck/500/PGIJR", "doubleCheck/500/uMPyn"],
    practice: [["doubleCheck", "Practice double checks"]],
  },
  {
    id: "removing-defender", level: "Intermediate", title: "Removing the defender",
    intro: [
      "Sometimes a piece is safe only because another piece guards it. Take or chase away that guard, and the piece it protected falls.",
      "It is often worth giving up material to remove a key defender: what you win next pays it back.",
    ],
    spot: [
      "For each enemy piece you would like to win, ask: what is guarding it?",
      "If one piece guards two things, it is overworked. Capture or attack it and see what is left loose.",
      "Captures with check or with a new threat are the best way to remove a defender, because the opponent has no time to fix things.",
    ],
    examples: ["capturingDefender/700/4hd3N", "capturingDefender/700/HvCPR", "capturingDefender/700/7ytCo"],
    practice: [["capturingDefender", "Practice removing the defender"]],
  },
  {
    id: "trapped", level: "Intermediate", title: "Trapped pieces",
    intro: [
      "A trapped piece has no safe square to go to. Attack it, and it will be lost however the opponent tries.",
      "Bishops trapped by pawns, knights stuck on the edge and queens that went pawn-grabbing are the usual victims.",
    ],
    spot: [
      "Look for enemy pieces deep in your half of the board, or on the edge, with few squares.",
      "Count the escape squares of a piece before you attack it: if every one is covered, it is trapped.",
      "A pawn move that takes away the last escape square is often the key move.",
    ],
    examples: ["trappedPiece/600/JRlRn", "trappedPiece/600/7i8hC", "trappedPiece/600/vzJWK"],
    practice: [["trappedPiece", "Practice trapped pieces"]],
  },
  {
    id: "smothered", level: "Intermediate", title: "Smothered mate",
    intro: [
      "In a smothered mate a knight gives check to a king that is completely surrounded by its own pieces. The king cannot move, and a knight's check cannot be blocked.",
      "It usually happens with the king in the corner, boxed in by its own rook and pawns.",
    ],
    spot: [
      "A king in the corner with its own pieces on every neighbouring square is in danger from a knight.",
      "Find the square from which a knight would give check, often f7 or f2, or h6 or h3 in the corner.",
      "A queen sacrifice that forces a rook into the last escape square is the classic way to set it up.",
    ],
    examples: ["smotheredMate/500/VDMNK", "smotheredMate/500/0DMIm", "smotheredMate/500/tdEij"],
    practice: [["smotheredMate", "Practice smothered mates"]],
  },
  {
    id: "long-mates", level: "Intermediate", title: "Mates in 3 to 6",
    intro: [
      "Longer mates are built from the same patterns as short ones. The difference is that you need a few forcing moves first to drive the king into the net or to clear the way.",
      "Forcing moves are checks, captures and threats that must be answered. With them, the opponent has few replies, so you can calculate the whole line.",
    ],
    spot: [
      "Picture the final mate first, then work backwards: which checks drive the king there?",
      "Prefer checks that leave the king only one square. Follow them one by one.",
      "If a check lets the opponent block, see whether the blocking piece can be taken with another check.",
    ],
    examples: ["mateIn3/400/Jahae", "mateIn4/600/eTpdp", "mateIn6/1100/6cXDx"],
    practice: [["mateIn3", "Mate in 3"], ["mateIn4", "Mate in 4"], ["mateIn5", "Mate in 5"], ["mateIn6", "Mate in 6"]],
  },
  {
    id: "deflection", level: "Intermediate", title: "Deflection",
    intro: [
      "A deflection forces an enemy piece away from an important job, such as guarding a square, a piece or the back rank.",
      "The usual tool is a check or a capture that the piece has to answer. Once it has moved, the thing it protected falls.",
    ],
    spot: [
      "Find a defender that does something vital. Can you attack it, or give it something it must take?",
      "Checks are the strongest deflections, because the opponent cannot ignore them.",
      "Ask: if this defender were gone, what would I win or mate?",
    ],
    examples: ["deflection/500/Y51KE", "deflection/500/r5lMz", "deflection/500/TiiAQ"],
    practice: [["deflection", "Practice deflection"]],
  },
  {
    id: "decoy", level: "Intermediate", title: "Decoy (attraction)",
    intro: [
      "A decoy lures an enemy piece, often the king, onto a square where it can be hit by a fork, a pin or a mate.",
      "It usually costs material: you offer a piece, the opponent has to take it, and the taking piece ends up on the wrong square.",
    ],
    spot: [
      "Look for a square where an enemy piece would be badly placed, such as a king that could be forked or mated there.",
      "Ask whether a capture or a check can force that piece onto the square.",
      "Then check that your follow-up really works after the piece arrives.",
    ],
    examples: ["attraction/500/o2q5V", "attraction/500/bAgMu", "attraction/500/Nfy3X"],
    practice: [["attraction", "Practice decoys"]],
  },
  {
    id: "sacrifice", level: "Intermediate", title: "Sacrifices",
    intro: [
      "A sacrifice gives up material on purpose to get something bigger: mate, more material back, or an attack that cannot be stopped.",
      "A good sacrifice is calculated: the opponent's replies are forced, and you can see the payoff.",
    ],
    spot: [
      "When a normal move almost works but one defender spoils it, ask whether giving up a piece removes that defender.",
      "Sacrifices around the enemy king are the most common: look at checks that cost a piece.",
      "Count to the end: after the sacrifice, what do you win or mate, and is it worth more than you gave?",
    ],
    examples: ["sacrifice/400/4eztj", "sacrifice/400/NvmtV", "sacrifice/400/8bsHC"],
    practice: [["sacrifice", "Practice sacrifices"]],
  },
  {
    id: "queen-sacrifice", level: "Intermediate", title: "Queen sacrifices",
    intro: [
      "Giving up the queen, the strongest piece, feels wrong, which is why queen sacrifices are so easy to miss.",
      "In these puzzles your queen is given up for good and not won back. What you get is worth more: usually mate, or a great deal of material.",
    ],
    spot: [
      "Look at every check your queen can give, even onto defended squares.",
      "If the piece that takes your queen opens a line or leaves a square, ask what your other pieces can do next.",
      "A queen check that drags the king or a defender onto a bad square is often the start of a mate.",
    ],
    examples: ["queenSacrifice/400/uWTW8", "queenSacrifice/400/kTxEi", "queenSacrifice/400/UlwB0"],
    practice: [["queenSacrifice", "Practice queen sacrifices"]],
  },
  {
    id: "rook-endgame", level: "Intermediate", title: "Rook endgames",
    intro: [
      "Rook endgames are the most common endgames. Active rooks win them: a rook that attacks is worth more than a rook that defends.",
      "Tactics still matter: checks that skewer the king and rook, rook trades that leave a won pawn endgame, and rooks that cut off the enemy king.",
    ],
    spot: [
      "Look for checks that line up the enemy king with its rook.",
      "Ask whether trading rooks leaves a pawn endgame you win.",
      "Put your rook behind passed pawns, your own or the opponent's.",
    ],
    examples: ["rookEndgame/400/OoDKW", "rookEndgame/400/uCdTQ", "rookEndgame/400/oft1v"],
    practice: [["rookEndgame", "Practice rook endgames"]],
  },

  /* ---------------------------------------------------------------- Advanced */
  {
    id: "underpromotion", level: "Advanced", title: "Underpromotion",
    intro: [
      "Underpromotion means promoting a pawn to a knight, bishop or rook instead of a queen.",
      "A knight is the usual choice, because it can give a check or a fork that a queen cannot. A rook or bishop is chosen to avoid stalemate.",
    ],
    spot: [
      "Before promoting, ask whether a knight on the promotion square would give check or fork two pieces.",
      "If a new queen would leave the opponent with no legal moves, it is stalemate: take a rook instead.",
      "These are rare, so they are worth looking for whenever a pawn is about to promote.",
    ],
    examples: ["underPromotion/700/FEaBa", "underPromotion/700/eRLgK", "underPromotion/700/7Tk8l"],
    practice: [["underPromotion", "Practice underpromotion"]],
  },
  {
    id: "mating-net", level: "Advanced", title: "Mating nets",
    intro: [
      "A mating net is a forced mate where at least one of your moves is not a check. You quietly take away the king's last escape squares, and the mate cannot be stopped.",
      "These are harder to see than mates made of checks only, because the key move looks calm.",
    ],
    spot: [
      "When the enemy king has only one or two squares, look for a quiet move that covers them.",
      "Ask: if it were my move again, would I have mate? If so, can the opponent stop it?",
      "Pawns and kings take part in nets too, especially in endgames.",
    ],
    examples: ["matingNet/500/nvmSt", "matingNet/500/tPeSl", "matingNet/700/7Kxw1"],
    practice: [["matingNet", "Practice mating nets"]],
  },
  {
    id: "intermezzo", level: "Advanced", title: "In-between moves",
    intro: [
      "An in-between move (also called an intermezzo or zwischenzug) is a surprise move played before the move everyone expects, usually before taking back a piece.",
      "It has to pose a threat the opponent must answer, such as a check or an attack on the queen. After that, you take back anyway and have gained something extra.",
    ],
    spot: [
      "Before you recapture automatically, look for a check or a bigger threat first.",
      "When the opponent starts an exchange, ask whether one of your pieces can take something else with check.",
      "Make sure the piece you meant to take back is still there afterwards.",
    ],
    examples: ["intermezzo/700/8ZGEe", "intermezzo/700/QQGPf", "intermezzo/700/2iJ58"],
    practice: [["intermezzo", "Practice in-between moves"]],
  },
  {
    id: "x-ray", level: "Advanced", title: "X-ray attacks",
    intro: [
      "An x-ray is an attack or defence through another piece. A rook behind your queen on the same file still guards the squares in front of the queen, even though the queen stands in the way.",
      "That hidden support lets you capture on a square that looks guarded only once.",
    ],
    spot: [
      "Count attackers and defenders on a square, including pieces lined up behind other pieces.",
      "When your queen and rook stand on the same line, a capture at the end of that line is backed by both.",
      "Back-rank tricks often use an x-ray: the queen goes in, gets taken, and the rook behind takes back with mate.",
    ],
    examples: ["xRayAttack/500/Qxnj2", "xRayAttack/500/Zsv6P", "xRayAttack/500/VIJpC"],
    practice: [["xRayAttack", "Practice x-rays"]],
  },
  {
    id: "clearance", level: "Advanced", title: "Clearance",
    intro: [
      "A clearance move empties a square, file or diagonal so that another piece can use it.",
      "The cleared piece usually moves with a threat, often a capture or a check, so the opponent has no time to fill the gap.",
    ],
    spot: [
      "Look for one of your own pieces that blocks a strong move by another piece.",
      "Ask where the blocking piece can go with a threat, or whether it can be given up to make way.",
      "Then check the move it made room for.",
    ],
    examples: ["clearance/600/QcfUQ", "clearance/600/r60Bq", "clearance/600/1361h"],
    practice: [["clearance", "Practice clearance"]],
  },
  {
    id: "interference", level: "Advanced", title: "Interference",
    intro: [
      "Interference means putting a piece between an enemy piece and what it defends, cutting the line between them.",
      "Once the line is blocked, the defended piece or square is suddenly loose, and you can take it or mate there.",
    ],
    spot: [
      "Find an enemy piece that defends something from far away along a line.",
      "Look for a square on that line where you can place a piece, even if it can be taken: if it is taken, the line may still be blocked or the defender pulled away.",
      "These combinations often include a check, so the opponent cannot repair the damage.",
    ],
    examples: ["interference/700/0mezG", "interference/700/KfaoJ", "interference/700/MjNpe"],
    practice: [["interference", "Practice interference"]],
  },
  {
    id: "zugzwang", level: "Advanced", title: "Zugzwang",
    intro: [
      "Zugzwang is a German word for being forced to move. In chess you cannot pass, and sometimes every legal move makes your position worse.",
      "It happens most in endgames, where there are few pieces left: a king has to step aside and let in the enemy king, or a pawn has to move and becomes weak.",
    ],
    spot: [
      "In endgames, ask: what if it were the opponent's move right now? Would every move hurt them?",
      "If so, look for a waiting move, often a king step or a spare pawn move, that keeps your position and hands them the move.",
      "Opposition, kings facing each other with one square between, is the simplest zugzwang.",
    ],
    examples: ["zugzwang/500/m6sW1", "zugzwang/500/UbEFJ", "zugzwang/500/uJgLz"],
    practice: [["zugzwang", "Practice zugzwang"]],
  },
  {
    id: "queen-endgame", level: "Advanced", title: "Queen endgames",
    intro: [
      "In queen endgames the queens can give check from far away, so kings are rarely safe and tactics decide everything.",
      "Watch for checks that skewer the king and queen, queen trades that leave a won pawn endgame, and pawns that are about to promote.",
    ],
    spot: [
      "Every check counts: look for checks that also attack the enemy queen.",
      "Trading queens is good when the pawn endgame that follows is winning for you.",
      "A pawn one or two steps from promotion is often worth more than other material.",
    ],
    examples: ["queenEndgame/400/S6N3U", "queenEndgame/400/AOm9H", "queenEndgame/400/XM9QG"],
    practice: [["queenEndgame", "Practice queen endgames"]],
  },
];
