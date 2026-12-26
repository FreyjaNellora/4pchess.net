(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  else if (root) root.HORNET2_ENGINES = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var NAME = 'Hornet beta 3.2.2';

  var FILES = {
    new: {
      file: 'engine-new-d8416c045b12.wasm',
      wasm_sha256: 'd8416c045b1203711aadca54c46888a61da108709af9bd202cd0afb9a166f1fd',
      programs: ['hornet2', 'ui_legal', 'ui_experts']
    }
  };

  var ENGINE_ENV = { HORNET2_CONFLICT_MAP: 'off', HORNET2_REVIEW: '0', HORNET2_PROMO_SCREEN: 'off' };
  var SEAT_ARGV = ['hornet2', '--rules', 'site', '--site', 'chesscom'];
  var PLANNER = ['--goal', 'ffa', '--search', 'directed', '--hybrid', 'none', '--review', 'off', '--depth', '4', '--nodes', '20000'];
  var NEW_FLAGS = PLANNER.concat(['--weights', 'army=1.6,danger_share=1,danger_slope=3.5,king_four=0.57,king_own=0.35,' +
                                 'king_other=0.08,king_lead=0.42,king_centre=0.231,pawn=1.6,army_two=1.2,held=0.2,king_fit=1']);
  var COMMON = ['rules site', 'goal ffa', 'lens off', 'setoption review 0'];
  var DIRECTED = COMMON.concat(['hybrid none', 'search directed', 'setoption tilt.beta 0.10', 'setoption gamma 0.98', 'setoption depth 12']);
  var PARANOID = COMMON.concat(['hybrid none', 'search paranoid', 'setoption tilt.beta 0', 'setoption gamma 1', 'setoption depth 12']);

  var NEW_ENV = {
    HORNET2_PLANNER: 'whole',
    HORNET2_BIGPIECE: '1',
    HORNET2_PLANS: '1',
    HORNET2_PLAN_W: '8.4,5.6,5.6',
    HORNET2_PLAN_SAFE: '1',
    HORNET2_E2_RELATIVE: '1',
    HORNET2_PLAN_TOPK: '1',
    HORNET2_PLAN_RANK: '1,0.75,0.5',
    HORNET2_EVAL_MEMO_BITS: '18',
    HORNET2_V1_NODES: '175000',
    HORNET2_V1_DEPTH: '40',
    HORNET2_ORDERING: 'deep',
    HORNET2_LOOKS: '3:0.5:2:rs:0.15:0:0.5:0:1:0.15',
    HORNET2_TEMPER: 'turns=map:0.2:3:1:2 first=parts:0.7 paranoid=-0.25:0.6:2:3:-3',
    HORNET2_TRADE_PRICE: '1',
    HORNET2_CASTLE: '1',
    HORNET2_HANDOVER: '2',
    HORNET2_MINOR_DANGER: '1',
    HORNET2_PAWN_DANGER: '1',
    HORNET2_PLAN_TRIGGERS: '1',
    HORNET2_PRICES: '1.5455:1.5455'
  };

  function merge() {
    var out = {};
    for (var i = 0; i < arguments.length; i++) for (var k in arguments[i]) if (Object.prototype.hasOwnProperty.call(arguments[i], k)) out[k] = arguments[i][k];
    return out;
  }

  var ENGINES = {
    NEW: {
      label: 'NMOE 4E - New Model Of Experts: 4 Experts',
      file: 'new',
      process: 'kept',
      argv: SEAT_ARGV.concat(NEW_FLAGS),
      env: merge(ENGINE_ENV, NEW_ENV),
      cmds: [],
      browser_env: { HORNET2_EVAL_MEMO_BITS: '18' }
    },
    DPF: {
      label: 'Engine 1: the previous engine',
      file: 'new',
      process: 'per-move',
      argv: SEAT_ARGV.slice(),
      env: merge(ENGINE_ENV),
      cmds: DIRECTED.concat(['setoption promo_screen a4', 'setoption nodes 20000']),
      browser_env: {}
    }
  };
  var MENU = ['NEW', 'DPF'];
  var DEFAULT_ENGINE = 'NEW';

  var REFEREE = { file: 'new', argv: ['hornet2', '--search', 'greedy', '--rules', 'site', '--site', 'chesscom'], env: merge(ENGINE_ENV) };
  var HELPER = { file: 'new', argv: ['ui_legal'], env: {} };
  var EXPERTS = { file: 'new', argv: ['ui_experts'], env: {} };

  function startArgv(rec) {
    var env = merge(rec.env || {}, rec.browser_env || {}), out = [];
    for (var k in env) if (Object.prototype.hasOwnProperty.call(env, k)) out.push('env:' + k + '=' + env[k]);
    return out.concat(rec.argv);
  }

  return { NAME: NAME, FILES: FILES, ENGINES: ENGINES, MENU: MENU, DEFAULT_ENGINE: DEFAULT_ENGINE,
           REFEREE: REFEREE, HELPER: HELPER, EXPERTS: EXPERTS,
           ENGINE_ENV: ENGINE_ENV, SEAT_ARGV: SEAT_ARGV, PLANNER: PLANNER, NEW_FLAGS: NEW_FLAGS, NEW_ENV: NEW_ENV,
           COMMON: COMMON, DIRECTED: DIRECTED, PARANOID: PARANOID, startArgv: startArgv };
});
