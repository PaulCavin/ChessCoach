"""Pages du parcours (D-018) : accueil, leçon, partie modèle. Pensées pour un écran de téléphone."""

from __future__ import annotations

import html
import json
import re
import sqlite3

import chess

from chesscoach.learn import store
from chesscoach.learn.curriculum import LESSONS, SPARRINGS, STAGES
from chesscoach.learn.model import Exercise, Lesson
from chesscoach.learn.path import current_estimate, lesson_states, next_lesson, stage_for
from chesscoach.play.rating import Estimate
from chesscoach.report.board import BOARD_JS, legal_moves, piece_symbols
from chesscoach.report.html import CSS, PWA_HEAD
from chesscoach.report.play_board import INPUT_CSS, INPUT_JS
from chesscoach.taxonomy.tags import LICHESS_THEMES

LEARN_CSS = """
.stage{margin-top:22px}.stage h2{margin:0;text-transform:none;letter-spacing:0;color:var(--text)}.stage p{margin:2px 0 10px}
.lessons{list-style:none;margin:0;padding:0}.lessons a{display:flex;gap:12px;align-items:center;min-height:52px;padding:8px 4px;border-top:1px solid var(--line);color:var(--text)}
.lessons .st{width:24px;height:24px;border-radius:50%;border:2px solid var(--line);flex:none;display:grid;place-items:center;font-size:.8rem}
.lessons .st.done{background:var(--green);border-color:var(--green);color:#10250f}.lessons .st.part{border-color:var(--orange)}
.lessons small{margin-left:auto;color:var(--muted);white-space:nowrap}.elo{font-size:2.6rem;font-weight:700;line-height:1.1;font-variant-numeric:tabular-nums}
.choices{display:grid;gap:8px;margin-top:12px}.choices .btn{text-align:left}
"""

START_LEVELS = (
    (450, "Je débute, je connais à peine les règles"),
    (800, "Je joue de temps en temps"),
    (1200, "Je joue souvent, je vois les tactiques simples"),
    (1600, "Joueur de club ou confirmé"),
    (2000, "Fort joueur de club"),
)


def page(title: str, body: str, *, css: str = "", script: str = "", pieces: bool = False) -> str:
    return (
        '<!doctype html><html lang="fr"><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width,initial-scale=1">'
        f"<title>{html.escape(title)} — ChessCoach</title>{PWA_HEAD}<style>{CSS}{INPUT_CSS}{LEARN_CSS}{css}</style>"
        f'<body><div class="wrap narrow">{piece_symbols() if pieces else ""}{body}</div>'
        + (f"<script>{BOARD_JS}{INPUT_JS}{script}</script>" if script else "")
        + "</body></html>"
    )


def as_json(data: object) -> str:
    """JSON insérable dans une balise script."""
    return json.dumps(data, ensure_ascii=False).replace("</", "<\\/")


def french(san: str) -> str:
    """Notation française pour l'affichage : roi R, dame D, tour T, fou F, cavalier C.

    python-chess 2 écrit « 7... Fb6 » et la version 1 « 7...Fb6 » : on garde une seule forme.
    """
    return re.sub(r"\.\.\. ?", "... ", san).translate(str.maketrans("KQRBN", "RDTFC"))


def elo_text(e: Estimate) -> str:
    if e.games == 0:
        return "Point de départ déclaré. Joue une première partie pour commencer l'estimation."
    plural = "s" if e.games > 1 else ""
    text = f"Entre {e.low} et {e.high} (90 % de confiance), sur {e.games} partie{plural}."
    return text + (" Estimation provisoire avant 5 parties." if e.provisional else "")


def hub(conn: sqlite3.Connection, username: str, chesscom: int | None = None) -> str:
    if store.start_elo(conn, username) is None:
        return _onboarding(chesscom)
    est = current_estimate(conn, username)
    states = lesson_states(conn, username)
    here = stage_for(est.elo)
    running = store.open_game(conn, username)
    advice = next_lesson(states, est.elo)
    lesson_btn = (
        f'<a class="btn main" href="/lesson/{advice[0].id}">{html.escape(advice[0].title)}</a>'
        f'<span class="muted" style="align-self:center">{advice[1]}</span>'
        if advice
        else '<span class="muted">Toutes les leçons sont faites. Les révisions reviendront à leur date.</span>'
    )
    play_btn = (
        f'<a class="btn" href="/play/{running["id"]}">Reprendre la partie en cours</a>'
        if running
        else '<a class="btn" href="/play">Jouer une partie qui compte pour l\'Elo</a>'
    )
    stages = []
    for stage in STAGES:
        items = []
        for lesson in (x for x in LESSONS if x.stage == stage.number):
            s = states[lesson.id]
            mark = (
                ("done", "✓", "acquise")
                if s.mastered
                else ("part", "", "à refaire")
                if s.score is not None
                else ("", "", "")
            )
            label = mark[2] or ("partie modèle" if lesson.game else "")
            items.append(
                f'<li><a href="/lesson/{lesson.id}"><span class="st {mark[0]}">{mark[1]}</span>'
                f"<span>{html.escape(lesson.title)}</span><small>{label}</small></a></li>"
            )
        done = sum(1 for x in LESSONS if x.stage == stage.number and states[x.id].mastered)
        opened = " open" if stage.number == here.number else ""
        stages.append(
            f'<details class="stage card"{opened}><summary><b>{stage.number}. {html.escape(stage.title)}</b> '
            f'<span class="muted">{done}/{len(items)}{" · ton étape" if opened else ""}</span></summary>'
            f'<p class="muted">{html.escape(stage.goal)}</p><ul class="lessons">{"".join(items)}</ul></details>'
        )
    body = f"""<div class="top"><h1>Mon parcours</h1><a href="/">Mes parties</a></div>
<div class="card"><div class="muted">Elo estimé par le jeu</div><div class="elo">{est.elo}</div>
<div class="muted">{elo_text(est)}{f" Dernière cote Chess.com : {chesscom}." if chesscom else ""} <a href="/play/about">Comment c'est calculé</a></div></div>
<div class="card" style="margin-top:12px"><b>Aujourd'hui</b><div class="row">{lesson_btn}</div>
<div class="row">{play_btn}</div></div>{"".join(stages)}"""
    return page("Mon parcours", body)


def _onboarding(chesscom: int | None) -> str:
    levels = (
        ((chesscom, f"Partir de ma dernière cote Chess.com ({chesscom})"), *START_LEVELS) if chesscom else START_LEVELS
    )
    choices = "".join(f'<button class="btn" data-elo="{elo}">{html.escape(text)}</button>' for elo, text in levels)
    body = f"""<div class="top"><h1>Mon parcours</h1></div><div class="card"><div class="big">Où en es-tu ?</div>
<p class="muted">Ce n'est qu'un point de départ : tes parties contre le coach corrigeront l'estimation.</p>
<div class="choices">{choices}</div><p id="err" class="no" role="alert"></p></div>"""
    script = """
document.querySelectorAll('[data-elo]').forEach(b=>b.onclick=()=>post('/api/level',{elo:+b.dataset.elo}).then(()=>location.reload()).catch(e=>{$('#err').textContent='Non enregistré : '+e.message}));"""
    return page("Mon parcours", body, script=script)


# --- leçon ----------------------------------------------------------------------------------------------------


def _code(board: chess.Board, move: chess.Move) -> str:
    return next(c for c in legal_moves(board) if c[:-1] == move.uci())


def _mates(board: chess.Board) -> list[chess.Move]:
    out = []
    for move in board.legal_moves:
        board.push(move)
        if board.is_checkmate():
            out.append(move)
        board.pop()
    return out


def exercise_payload(ex: Exercise) -> dict:
    board = chess.Board(ex.fen)
    user = board.turn
    steps = []
    for sans in ex.steps():
        accepted = [board.parse_san(s) for s in sans]
        move = accepted[0]
        step = {"fen": board.fen(), "move": _code(board, move), "san": board.san(move), "user": board.turn == user}
        if step["user"]:
            step["legal"] = legal_moves(board)
            step["accept"] = sorted({_code(board, m) for m in (*accepted, *_mates(board)) if m != move})
        steps.append(step)
        board.push(move)
    return {
        "prompt": ex.prompt,
        "explain": ex.explain,
        "line": french(chess.Board(ex.fen).variation_san([chess.Move.from_uci(s["move"][:-1]) for s in steps])),
        "steps": steps,
        "final": board.fen(),
        "flip": user == chess.BLACK,
    }


def line_steps(moves: str, white: bool, notes: dict[int, str]) -> tuple[list[dict], str]:
    """Étapes d'une suite de coups où l'élève joue un camp ; retourne aussi la position finale."""
    board = chess.Board()
    guess = [ply for ply in range(1, len(moves.split()) + 1) if (ply % 2 == 1) == white]
    return _steps(board, moves, set(guess), notes), board.fen()


def _steps(board: chess.Board, moves: str, guess: set[int], notes: dict[int, str]) -> list[dict]:
    steps = []
    for ply, san in enumerate(moves.split(), start=1):
        move = board.parse_san(san)
        number = f"{board.fullmove_number}{'.' if board.turn else '…'}"
        step = {"fen": board.fen(), "move": _code(board, move), "san": board.san(move), "user": ply in guess}
        if step["user"]:
            step |= {"legal": legal_moves(board), "accept": []}
        if ply in notes:
            step["note"] = f"{number}{french(step['san'])} : {notes[ply]}"
        steps.append(step)
        board.push(move)
    return steps


def game_payload(lesson: Lesson) -> dict:
    game = lesson.game
    assert game is not None
    board = chess.Board()
    steps = _steps(board, game.moves, set(game.guess), {**game.notes, **game.guess})
    return {
        "prompt": "Trouve le coup joué dans la partie.",
        "explain": f"{game.white} – {game.black}, {game.event} : {game.result}.",
        "line": "",
        "steps": steps,
        "final": board.fen(),
        "flip": min(game.guess) % 2 == 0,
    }


LESSON_JS = """
const svg=$('svg.board');let k=-1,step=0,missed=false,phase='intro',msg='',okMove=null,result=[],token=0;
const E=()=>D.items[k],S=()=>E().steps[step],isGame=D.game;
const input=boardInput(svg,{legal:()=>phase==='ask'?S().legal:[],fen:()=>S().fen,draw,move:answer});
function draw(){const it=E();const end=step>=it.steps.length;const e=input.extra();if(step>0||okMove)lastHl(e,okMove||it.steps[step-1].move);
$('#bsq').innerHTML=renderBoard(okMove?applyMove(S().fen,okMove):end?it.final:S().fen,e)}
function start(n){k=n;step=0;missed=false;msg='';okMove=null;input.clear();flip=E().flip;$('#intro').hidden=true;$('#work').hidden=false;run()}
function run(){const t=++token;if(step>=E().steps.length)return finish();const s=S();if(s.user){phase='ask';paint();return}
phase='auto';paint();setTimeout(()=>{if(t!==token)return;const n=s.note;step++;if(n){phase='note';msg=n;paint()}else run()},isGame?450:600)}
function answer(code){const s=S();input.clear();if(code===s.move||s.accept.includes(code)){if(isGame){result.push(!missed);missed=false;step++;phase='note';msg=s.note;paint();return}
if(code!==s.move){okMove=code;return finish()}
step++;run()}
else{missed=true;msg=isGame?fr(sanOf(s.fen,code))+' : ce n\\'est pas le coup de la partie. Regarde encore.':fr(sanOf(s.fen,code))+' : ce n\\'est pas la solution. Regarde encore.';paint()}}
function show(){missed=true;msg='';answer(S().move)}
function finish(){token++;if(!isGame)result.push(!missed);phase='done';paint()}
function btn(id,t,main){return `<button class="btn ${main?'main':''}" id="${id}">${t}</button>`}
function on(id,f){const b=$('#'+id);if(b)b.onclick=f}
function paint(){draw();const it=E();let h='';
const turn=phase==='ask'?(S().fen.split(' ')[1]==='w'?'Aux blancs de jouer. ':'Aux noirs de jouer. '):'';
$('#count').textContent=isGame?'':`Exercice ${k+1} sur ${D.items.length}`;$('#bar').style.width=(isGame?step/it.steps.length:(k+(phase==='done'?1:0))/D.items.length)*100+'%';
if(phase==='ask')h=`<div class="big">${esc(it.prompt)}</div><p class="muted">${turn}</p>${msg?`<p class="no">${esc(msg)}</p>`:''}<div class="row">${btn('show','Montrer le coup')}</div>`;
else if(phase==='auto')h='<p class="muted">…</p>';
else if(phase==='note')h=`<p>${esc(msg)}</p><div class="row">${btn('go','Continuer',1)}</div>`;
else{const good=result[result.length-1];const last=k+1>=D.items.length;
h=(isGame?'':`<div class="big ${good?'ok':'no'}">${good?'Trouvé du premier coup':'À retenir'}</div>`)+`<p>${esc(it.explain)}</p>${it.line?`<p class="muted">${esc(it.line)}</p>`:''}<div class="row">${btn('next',last?'Terminer la leçon':'Exercice suivant',1)}</div>`}
$('#panel').innerHTML=h;on('show',show);on('go',()=>{msg='';run()});on('next',()=>k+1<D.items.length?start(k+1):end())}
function end(){const ok=result.filter(Boolean).length,n=result.length;$('#work').hidden=true;$('#end').hidden=false;
$('#score').textContent=ok+' sur '+n+' du premier coup';$('#verdict').textContent=ok/n>=D.mastery?'Leçon acquise. Elle reviendra en révision.':'Elle reviendra bientôt. Tu peux aussi la refaire maintenant.';save(ok,n)}
function save(ok,n){post('/api/lesson',{lesson:D.id,correct:ok,total:n}).then(j=>{$('#saved').textContent='Prochaine révision : '+j.due}).catch(e=>{$('#saved').innerHTML='Résultat non enregistré : '+esc(e.message)+'. <button class="btn" id="retry">Réessayer</button>';on('retry',()=>save(ok,n))})}
$('#start').onclick=()=>start(0);$('#again').onclick=()=>{result=[];$('#end').hidden=true;start(0)};
"""


def lesson_page(lesson: Lesson, mastery: float) -> str:
    items = [game_payload(lesson)] if lesson.game else [exercise_payload(e) for e in lesson.exercises]
    data = {"id": lesson.id, "game": lesson.game is not None, "items": items, "mastery": mastery}
    ideas = "".join(f"<p>{html.escape(p)}</p>" for p in lesson.idea)
    sources = "<br>".join(
        f'<a href="{html.escape(s.url)}" target="_blank" rel="noopener">{html.escape(s.author)} : {html.escape(s.title)}</a>'
        for s in lesson.sources
    )
    drills = "".join(
        f'<button class="btn" data-sparring="{sid}">{html.escape(SPARRINGS[sid].title)}</button>'
        for sid in lesson.sparrings
    )
    drill_card = (
        f'<div class="card" style="margin-top:12px"><b>À jouer contre le coach</b>'
        f'<p class="muted" style="margin:4px 0 0">Ces positions ne comptent pas pour l\'Elo.</p>'
        f'<div class="choices">{drills}</div><p id="err" class="no" role="alert"></p></div>'
        if drills
        else ""
    )
    puzzle = next((t for t in lesson.tags if LICHESS_THEMES[t]), None)
    more = f'<a class="btn" href="/puzzle/{puzzle}">Puzzles sur ce thème</a>' if puzzle else ""
    start = "Voir la partie" if lesson.game else f"Commencer les {len(items)} exercices"
    body = f"""<div class="top"><h1>{html.escape(lesson.title)}</h1><a href="/learn">Mon parcours</a></div>
<div id="intro"><div class="card">{ideas}<p><b>À te demander en partie :</b> {html.escape(lesson.habit)}</p>
<div class="row"><button class="btn main" id="start">{start}</button></div></div>
{drill_card}
<p class="muted">Pour aller plus loin en vidéo :<br>{sources}</p></div>
<div id="work" hidden><div class="muted" id="count"></div><div class="bar"><i id="bar"></i></div>
<div class="boardwrap"><svg class="board" viewBox="0 0 360 360"><g id="bsq"></g></svg></div>
<div class="card panel" id="panel" aria-live="polite"></div></div>
<div id="end" hidden><div class="card"><div class="big" id="score"></div><p id="verdict"></p><p class="muted" id="saved"></p>
<div class="row"><a class="btn main" href="/learn">Retour au parcours</a><button class="btn" id="again">Refaire</button>{more}</div></div></div>"""
    script = f"const D={as_json(data)};{LESSON_JS}{SPARRING_JS if drills else ''}"
    return page(lesson.title, body, script=script, pieces=True)


SPARRING_JS = """
document.querySelectorAll('[data-sparring]').forEach(b=>b.onclick=()=>{b.disabled=true;post('/api/play/new',{sparring:b.dataset.sparring}).then(j=>location='/play/'+j.id).catch(e=>{b.disabled=false;$('#err').textContent=e.message})});"""
