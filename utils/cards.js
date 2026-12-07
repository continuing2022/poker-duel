const SUITS = [
    { key: 'S', symbol: '♠', name: '黑桃', color: 'black' },
    { key: 'H', symbol: '♥', name: '红桃', color: 'red' },
    { key: 'C', symbol: '♣', name: '梅花', color: 'black' },
    { key: 'D', symbol: '♦', name: '方块', color: 'red' },
];

const RANK_LABELS = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

function createDeck() {
    const deck = [];
    for (let s = 0; s < SUITS.length; s++) {
        for (let r = 1; r <= 13; r++) {
            deck.push(SUITS[s].key + r);
        }
    }
    deck.push('j1'); // 小王
    deck.push('j2'); // 大王
    return deck;
}

function shuffle(cards) {
    const result = cards.slice();
    for (let i = result.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmp = result[i];
        result[i] = result[j];
        result[j] = tmp;
    }
    return result;
}

function parse(card) {
    if (card.charAt(0) === 'j') {
        return { joker: true, rank: card === 'j2' ? 17 : 16, suit: 'J' };
    }
    return { joker: false, suit: card.charAt(0), rank: parseInt(card.slice(1), 10) };
}

function suitMeta(key) {
    for (let i = 0; i < SUITS.length; i++) {
        if (SUITS[i].key === key) return SUITS[i];
    }
    return SUITS[0];
}

function rankLabel(rank) {
    return RANK_LABELS[rank] || String(rank);
}

// 牌力：3 最小，A 大于 K 小于 2，小王、大王最大。
function power(rank) {
    if (rank === 1) return 14;
    if (rank === 2) return 15;
    return rank;
}

function cardView(card) {
    const parsed = parse(card);
    if (parsed.joker) {
        const big = parsed.rank === 17;
        return {
            code: card,
            suit: 'J',
            rank: parsed.rank,
            suitName: '王',
            symbol: big ? '★' : '☆',
            color: big ? 'red' : 'black',
            label: big ? '大王' : '小王',
            text: big ? '大王' : '小王',
            art: big ? '/assets/cards/joker-big.png' : '/assets/cards/joker-small.png',
            joker: true,
        };
    }
    const meta = suitMeta(parsed.suit);
    return {
        code: card,
        suit: parsed.suit,
        rank: parsed.rank,
        suitName: meta.name,
        symbol: meta.symbol,
        color: meta.color,
        label: rankLabel(parsed.rank),
        text: meta.symbol + rankLabel(parsed.rank),
        art: '',
        joker: false,
    };
}

// 手牌从左到右按牌力从大到小排列，同点数按花色固定顺序。
function sortHand(cards) {
    const order = { S: 0, H: 1, C: 2, D: 3, J: 4 };
    return cards.slice().sort(function (a, b) {
        const pa = parse(a);
        const pb = parse(b);
        const wa = power(pa.rank);
        const wb = power(pb.rank);
        if (wa !== wb) return wb - wa;
        if (pa.joker !== pb.joker) return pa.joker ? -1 : 1;
        return order[pa.suit] - order[pb.suit];
    });
}

// 桌面牌从左到右按牌力从小到大排列，同点数按花色固定顺序（与手牌方向相反）。
function sortTable(cards) {
    const order = { S: 0, H: 1, C: 2, D: 3, J: 4 };
    return cards.slice().sort(function (a, b) {
        const pa = parse(a);
        const pb = parse(b);
        const wa = power(pa.rank);
        const wb = power(pb.rank);
        if (wa !== wb) return wa - wb;
        return order[pa.suit] - order[pb.suit];
    });
}

// 一副 54 张牌洗好后，从 firstSeat 开始「我一张、对面一张」交替发 32 张；
// 每人 16 张，剩余 22 张本轮不用。firstSeat 只决定谁拿洗好后的第 1 张牌。
function dealHands(deck, firstSeat) {
    const hands = [[], []];
    const firstIndex = firstSeat === 2 ? 1 : 0;
    for (let i = 0; i < 32; i++) {
        hands[(firstIndex + i) % 2].push(deck[i]);
    }
    return [sortHand(hands[0]), sortHand(hands[1])];
}

// 连续牌里 A 当作 14，2 和大小王不参与连续牌型。
function straightValue(rank) {
    return power(rank);
}

function isConsecutiveRanks(ranks) {
    if (!ranks || ranks.length < 2) return false;
    const values = ranks.map(straightValue).sort(function (a, b) { return a - b; });
    for (let i = 1; i < values.length; i++) {
        if (values[i] !== values[i - 1] + 1) return false;
    }
    return true;
}

// 允许的牌型：单张、对子、5 张以上顺子、3 对以上连对、三带一、三带二、
// 飞机（连续三张，可单独出 / 带单张 / 带对子）、炸弹、王炸。
function analyzeCombo(codes) {
    if (!codes || codes.length === 0) return null;
    const parsed = codes.map(parse);
    const n = codes.length;
    const jokers = parsed.filter(function (p) { return p.joker; });
    const normal = parsed.filter(function (p) { return !p.joker; });
    const counts = {};
    normal.forEach(function (p) { counts[p.rank] = (counts[p.rank] || 0) + 1; });
    const ranks = Object.keys(counts).map(Number).sort(function (a, b) { return a - b; });

    if (n === 2 && jokers.length === 2) {
        return { type: 'rocket', main: 17, length: 2, label: '王炸' };
    }
    if (n === 1) {
        return { type: 'single', main: power(parsed[0].rank), length: 1, label: '单张' };
    }
    if (n === 2 && jokers.length === 0 && ranks.length === 1 && counts[ranks[0]] === 2) {
        return { type: 'pair', main: power(ranks[0]), length: 2, label: '对子' };
    }
    if (n === 4 && jokers.length === 0 && ranks.length === 1 && counts[ranks[0]] === 4) {
        return { type: 'bomb', main: power(ranks[0]), length: 4, label: '炸弹' };
    }
    if (n === 4) {
        const triple = ranks.find(function (r) { return counts[r] === 3; });
        if (triple !== undefined) {
            return { type: 'triple_single', main: power(triple), length: 4, label: '三带一' };
        }
    }
    if (n === 5 && jokers.length === 0 && ranks.length === 2) {
        const triple = ranks.find(function (r) { return counts[r] === 3; });
        const pair = ranks.find(function (r) { return counts[r] === 2; });
        if (triple !== undefined && pair !== undefined) {
            return { type: 'triple_pair', main: power(triple), length: 5, label: '三带二' };
        }
    }

    // 顺子：5 张及以上连续单牌，A 当最大，2 和王不参与。
    if (n >= 5 && jokers.length === 0 && ranks.length === n && ranks.every(function (r) { return r !== 2; })) {
        if (isConsecutiveRanks(ranks)) {
            const values = ranks.map(straightValue);
            return { type: 'straight', main: Math.max.apply(null, values), length: n, label: n + '张顺子' };
        }
    }

    // 连对：3 对及以上连续对子，如 334455、445566，可一直到 A。
    if (n >= 6 && n % 2 === 0 && jokers.length === 0 && ranks.length === n / 2 &&
        ranks.every(function (r) { return r !== 2 && counts[r] === 2; }) && isConsecutiveRanks(ranks)) {
        const values = ranks.map(straightValue);
        return { type: 'pair_straight', main: Math.max.apply(null, values), length: n, label: (n / 2) + '连对' };
    }

    // 飞机主体：k 个连续三张（k >= 2），A 当最大，2 和王不参与。
    function airplaneBody(k) {
        const triples = ranks.filter(function (r) { return counts[r] === 3 && r !== 2; });
        if (triples.length !== k || !isConsecutiveRanks(triples)) return null;
        return { triples: triples, main: Math.max.apply(null, triples.map(straightValue)) };
    }

    // 纯飞机：333444、333444555 等。
    if (n >= 6 && n % 3 === 0 && jokers.length === 0) {
        const body = airplaneBody(n / 3);
        if (body) {
            const k = n / 3;
            return { type: 'airplane', main: body.main, length: n, tripleCount: k, label: k === 2 ? '飞机' : k + '连飞机' };
        }
    }

    // 飞机带单：每个三张带一张单牌，如 333444 带 5、6；大小王也能当单翅。
    if (n >= 8 && n % 4 === 0) {
        const k = n / 4;
        const body = airplaneBody(k);
        if (body) {
            const wings = parsed.filter(function (p) { return p.joker || body.triples.indexOf(p.rank) < 0; });
            if (wings.length === k) {
                return { type: 'airplane_single', main: body.main, length: n, tripleCount: k, label: '飞机带单' };
            }
        }
    }

    // 飞机带对：每个三张带一对，如 333444 带 55、66。
    if (n >= 10 && n % 5 === 0 && jokers.length === 0) {
        const k = n / 5;
        const body = airplaneBody(k);
        if (body) {
            const wingCounts = {};
            parsed.forEach(function (p) {
                if (body.triples.indexOf(p.rank) < 0) wingCounts[p.rank] = (wingCounts[p.rank] || 0) + 1;
            });
            const wingRanks = Object.keys(wingCounts).map(Number);
            if (wingRanks.length === k && wingRanks.every(function (r) { return wingCounts[r] === 2; })) {
                return { type: 'airplane_pair', main: body.main, length: n, tripleCount: k, label: '飞机带双' };
            }
        }
    }

    return null;
}

// 压牌：王炸最大，炸弹压普通牌，其他必须同牌型同张数且主点数更大。
function canBeatCards(cards, topCards) {
    const mine = analyzeCombo(cards);
    if (!mine) return false;
    if (!topCards || topCards.length === 0) return true;
    const top = analyzeCombo(topCards);
    if (!top) return true;

    if (top.type === 'rocket') return false;
    if (mine.type === 'rocket') return true;

    if (mine.type === 'bomb') {
        if (top.type === 'bomb') return mine.main > top.main;
        return true;
    }
    if (top.type === 'bomb') return false;

    if (mine.type !== top.type || mine.length !== top.length) return false;
    return mine.main > top.main;
}

// 同点数牌等价。每种点数组合只保留一组花色，提示不会在等价牌之间循环。
function findPlays(hand, topCards) {
    const top = analyzeCombo(topCards);
    if (top && top.type === 'rocket') return [];
    const groups = Array.from({ length: 18 }, function () { return []; });
    sortTable(hand).forEach(function (code) {
        groups[power(parse(code).rank)].push(code);
    });
    const ranks = groups.map(function (_, rank) { return rank; })
        .filter(function (rank) { return groups[rank].length; });
    const moves = [];
    const seen = new Set();

    function add(codes) {
        const combo = analyzeCombo(codes);
        if (!combo || !canBeatCards(codes, topCards)) return;
        const signature = sortTable(codes).join(',');
        if (seen.has(signature)) return;
        seen.add(signature);
        const used = {};
        codes.forEach(function (code) {
            const rank = power(parse(code).rank);
            used[rank] = (used[rank] || 0) + 1;
        });
        const splits = Object.keys(used).reduce(function (total, rank) {
            return total + (used[rank] < groups[rank].length ? groups[rank].length - 1 : 0);
        }, 0);
        moves.push({
            codes: codes,
            combo: combo,
            splits: splits,
            special: combo.type === 'rocket' ? 2 : (combo.type === 'bomb' ? 1 : 0),
            strength: Object.keys(used).reduce(function (total, rank) { return total + rank * used[rank]; }, 0),
        });
    }

    function wants(type, length) {
        return !top || (top.type === type && top.length === length);
    }

    function leadScore(move) {
        return move.codes.length - 2 * move.splits;
    }

    ranks.forEach(function (rank) {
        const group = groups[rank];
        if (wants('single', 1)) add(group.slice(0, 1));
        if (group.length >= 2 && wants('pair', 2)) add(group.slice(0, 2));
        if (group.length === 4) add(group);
        if (group.length < 3) return;
        ranks.filter(function (wing) { return wing !== rank; }).forEach(function (wing) {
            if (wants('triple_single', 4)) add(group.slice(0, 3).concat(groups[wing][0]));
            if (groups[wing].length >= 2 && wants('triple_pair', 5)) {
                add(group.slice(0, 3).concat(groups[wing].slice(0, 2)));
            }
        });
    });
    if (groups[16].length && groups[17].length) add(groups[16].concat(groups[17]));

    function runs(copies, minLength, visit) {
        for (let first = 3; first <= 14; first++) {
            let body = [];
            for (let rank = first; rank <= 14 && groups[rank].length >= copies; rank++) {
                body = body.concat(groups[rank].slice(0, copies));
                if (rank - first + 1 >= minLength) visit(body, first, rank);
            }
        }
    }
    runs(1, 5, function (body) { if (wants('straight', body.length)) add(body); });
    runs(2, 3, function (body) { if (wants('pair_straight', body.length)) add(body); });
    runs(3, 2, function (body, first, last) {
        const count = last - first + 1;
        if (wants('airplane', body.length)) add(body);
        const wings = ranks.filter(function (rank) { return rank < first || rank > last; });

        function addWings(index, remaining, codes, pairs) {
            if (!remaining) { add(body.concat(codes)); return; }
            if (index === wings.length) return;
            const group = groups[wings[index]];
            const size = pairs ? 2 : 1;
            const limit = Math.min(remaining, pairs ? Math.min(1, Math.floor(group.length / 2)) : group.length);
            for (let take = 0; take <= limit; take++) {
                addWings(index + 1, remaining - take, codes.concat(group.slice(0, take * size)), pairs);
            }
        }
        if (wants('airplane_single', count * 4)) addWings(0, count, [], false);
        if (wants('airplane_pair', count * 5)) addWings(0, count, [], true);
    });

    return moves.sort(function (a, b) {
        const immediate = Number(b.codes.length === hand.length) - Number(a.codes.length === hand.length);
        return immediate || a.special - b.special ||
            (top ? a.splits - b.splits : leadScore(b) - leadScore(a)) ||
            a.combo.main - b.combo.main || a.strength - b.strength;
    }).map(function (move) { return move.codes; });
}

function comboText(codes) {
    const combo = analyzeCombo(codes);
    if (!combo) return '';
    const labels = codes.map(function (code) { return cardView(code).text; });
    return combo.label + '（' + labels.join(' ') + '）';
}

function makeRound(startSeat, roundNo) {
    // 先手玩家拿洗好后的第 1 张，然后一人一张交替发，双方完全对称。
    const hands = dealHands(shuffle(createDeck()), startSeat);
    return {
        status: 'playing',
        turn: startSeat,
        top: null,
        winner: 0,
        remaining: 22,
        startSeat: startSeat,
        lastAction: '第 ' + roundNo + ' 轮开始，洗牌后由玩家 ' + startSeat + ' 先拿第 1 张并先出，一人一张交替发，剩余 22 张不抓',
        history: [],
        p1: { hand: hands[0] },
        p2: { hand: hands[1] },
    };
}

const cardRules = {
    SUITS: SUITS,
    createDeck: createDeck,
    shuffle: shuffle,
    parse: parse,
    power: power,
    cardView: cardView,
    sortHand: sortHand,
    sortTable: sortTable,
    dealHands: dealHands,
    analyzeCombo: analyzeCombo,
    canBeatCards: canBeatCards,
    findPlays: findPlays,
    comboText: comboText,
    makeRound: makeRound,
};

if (typeof module !== 'undefined' && module.exports) module.exports = cardRules;
else globalThis.PokerCards = cardRules;
