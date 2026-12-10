// Neo Arcade: the zips in its own folder (App Files/Neo Arcade/roms, where the person drops
// them or Directories > Add roms copies them), played by FinalBurn Neo (Nostalgist runs
// RetroArch's FBNeo core, served from this app's folder: it works offline). The frontend is
// the RAGE theme, NeoRAGEx's: the game list, the options (pages as NeoRAGEx's: controls,
// directories, video, audio, machine, misc, each setting a real one), a preview of the chosen
// game (snaps/<set>.png) and the events. A game plays over the whole window; Esc brings the
// frontend back. Words come from langs/<code>.json (English complete, others fall back to it).
(() => {
  const $ = (id) => document.getElementById(id);
  const sdk = window.webpc;
  const GAMES = window.NEO_GAMES;
  const BIOS = 'neogeo.zip';
  const ROMS = 'roms';
  const SNAP_AFTER_MS = 25000; // a game with no picture gets one after this much play
  const ROW = 15; // the list's line, as NeoRAGEx's
  const ROWS = 19; // lines the list shows
  const THUMB = 26; // the scroll bar's thumb, fixed as NeoRAGEx's
  const TRACE_MS = 2000; // the frames' trace
  const SHOWN_MS = 2350; // the panels' contents, a moment after the frames close
  const LANGUAGES = ['en', 'es'];

  let where = ''; // the app's folder, to say where the ROMs go
  let games = []; // { set, file, path, title, year, maker, known, snap }
  let pick = -1;
  let top = 0; // the first line the list shows
  let hasBios = false;
  let emu = null; // the running Nostalgist
  let playing = null; // the game it plays
  let paused = false;
  let started = 0;
  let page = 'main'; // the options panel's page

  // ------------------------------------------------------------ words

  let en = {};
  let words = {};
  let language = 'en';
  /** A word by its path ('events.found'), its placeholders filled ({n}). */
  const t = (path, fill = {}) => {
    const [section, key] = path.split('.');
    const text = words[section]?.[key] ?? en[section]?.[key] ?? path;
    return text.replace(/\{(\w+)\}/g, (_, k) => (k in fill ? String(fill[k]) : `{${k}}`));
  };
  const load = async (code) => (await fetch(`langs/${code}.json`)).json();
  /** English under the chosen language, section by section. */
  async function setLanguage(code, remember = true) {
    if (!LANGUAGES.includes(code)) code = 'en';
    const chosen = code === 'en' ? en : await load(code);
    words = {};
    for (const section of Object.keys(en)) words[section] = { ...en[section], ...(chosen[section] ?? {}) };
    language = code;
    document.documentElement.lang = code;
    if (remember) await sdk.storage.set('language', code).catch(() => {});
    paint();
  }
  /** The person's choice, else the desktop's language, else the browser's, else English. */
  async function initLanguage() {
    en = await load('en');
    words = en;
    const saved = await sdk.storage.get('language').catch(() => null);
    const wanted = [saved, document.documentElement.lang, ...(navigator.languages ?? [])].filter(Boolean).map((l) => String(l).toLowerCase().slice(0, 2));
    await setLanguage(wanted.find((l) => LANGUAGES.includes(l)) ?? 'en', false);
  }
  /** Every word on the stage, again (after a language change). */
  function paint() {
    $('optionsTitle').textContent = t('panels.options');
    $('previewTitle').textContent = t('panels.preview');
    $('eventsTitle').textContent = t('panels.events');
    $('launch').textContent = t('buttons.launch');
    $('import').textContent = t('buttons.import');
    $('exit').textContent = t('buttons.exit');
    $('footLeft').textContent = t('footer.left');
    $('footRight').textContent = t('footer.right');
    listTitle();
    if (!games.length) render();
    show(page);
  }

  // ------------------------------------------------------------ settings

  const KEYS = ['up', 'down', 'left', 'right', 'a', 'b', 'c', 'd', 'coin', 'start'];
  const DEFAULTS = {
    smooth: false,
    scanlines: false,
    aspect: '4:3',
    fullscreen: true, // as NeoRAGEx, which always took the whole screen
    volume: 8, // of 10, as NeoRAGEx's 80
    sound: true,
    system: 'MVS',
    keys: {
      p1: { up: 'up', down: 'down', left: 'left', right: 'right', a: 'z', b: 'x', c: 'a', d: 's', coin: 'rshift', start: 'enter' },
      p2: { up: 'keypad8', down: 'keypad2', left: 'keypad4', right: 'keypad6', a: 'b', b: 'n', c: 'm', d: 'comma', coin: 'num3', start: 'num1' },
    },
  };
  let settings = structuredClone(DEFAULTS);
  async function loadSettings() {
    const saved = await sdk.storage.get('settings').catch(() => null);
    if (saved && typeof saved === 'object') {
      settings = { ...structuredClone(DEFAULTS), ...saved, keys: { p1: { ...DEFAULTS.keys.p1, ...saved.keys?.p1 }, p2: { ...DEFAULTS.keys.p2, ...saved.keys?.p2 } } };
    }
    applyView();
  }
  const saveSettings = () => sdk.storage.set('settings', settings).catch(() => {});
  /** What shows on the game at once: its proportion and scanlines. */
  function applyView() {
    $('game').classList.toggle('fill', settings.aspect === 'fill');
    $('game').classList.toggle('scanlines', settings.scanlines);
  }

  /** RetroArch's names for keys, from the browser's codes. */
  const RETRO = (code) => {
    if (/^Key[A-Z]$/.test(code)) return code.slice(3).toLowerCase();
    if (/^Digit\d$/.test(code)) return `num${code.slice(5)}`;
    if (/^Numpad\d$/.test(code)) return `keypad${code.slice(6)}`;
    if (/^F\d{1,2}$/.test(code)) return code.toLowerCase();
    return (
      {
        ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Enter: 'enter', NumpadEnter: 'kp_enter', ShiftLeft: 'shift', ShiftRight: 'rshift',
        ControlLeft: 'ctrl', ControlRight: 'rctrl', AltLeft: 'alt', AltRight: 'ralt', Space: 'space', Tab: 'tab', Backspace: 'backspace', Comma: 'comma',
        Period: 'period', Slash: 'slash', Semicolon: 'semicolon', Quote: 'quote', Minus: 'minus', Equal: 'equals', BracketLeft: 'leftbracket',
        BracketRight: 'rightbracket', Backslash: 'backslash', NumpadAdd: 'add', NumpadSubtract: 'subtract', NumpadMultiply: 'multiply',
        NumpadDivide: 'divide', NumpadDecimal: 'kp_period',
      }[code] ?? null
    );
  };
  /** A RetroArch key name as the setup shows it (NeoRAGEx writes them in capitals). */
  const keyName = (retro) => {
    if (/^keypad\d$/.test(retro)) return `NUMPAD${retro.slice(6)}`;
    if (/^num\d$/.test(retro)) return retro.slice(3);
    return (
      {
        rshift: 'RSHIFT', shift: 'SHIFT', rctrl: 'RCTRL', ralt: 'RALT', comma: ',', period: '.', slash: '/', semicolon: ';', quote: "'", minus: '-', equals: '=',
        leftbracket: '[', rightbracket: ']', backslash: '\\', kp_enter: 'NUMPAD ENTER', kp_period: 'NUMPAD .', add: 'NUMPAD +', subtract: 'NUMPAD -',
        multiply: 'NUMPAD *', divide: 'NUMPAD /',
      }[retro] ?? retro.toUpperCase()
    );
  };

  /** The settings as RetroArch's (Neo Geo's buttons A B C D are the RetroPad's B A Y X). */
  function retroarch() {
    const config = {
      input_exit_emulator: 'nul',
      input_menu_toggle: 'nul',
      video_smooth: settings.smooth,
      audio_mute_enable: !settings.sound,
      audio_volume: settings.volume <= 0 ? -80 : Math.round(20 * Math.log10(settings.volume / 10) * 10) / 10,
    };
    const pad = { up: 'up', down: 'down', left: 'left', right: 'right', a: 'b', b: 'a', c: 'y', d: 'x', coin: 'select', start: 'start' };
    for (const [player, n] of [['p1', 1], ['p2', 2]]) for (const k of KEYS) config[`input_player${n}_${pad[k]}`] = settings.keys[player][k];
    return config;
  }

  // ------------------------------------------------------------ bytes

  const toBase64 = (blob) =>
    new Promise((done, fail) => {
      const r = new FileReader();
      r.onload = () => done(String(r.result).slice(String(r.result).indexOf(',') + 1));
      r.onerror = () => fail(r.error);
      r.readAsDataURL(blob);
    });
  /** A file in the app's folder as a Blob, read through a stream URL (ROMs are big). */
  const read = async (path, type) => {
    const response = await fetch(await sdk.appFiles.streamUrl(path));
    if (!response.ok) throw new Error(`${path.split('/').pop()}: ${response.status}`);
    const blob = await response.blob();
    return type ? new Blob([blob], { type }) : blob;
  };
  const listed = async (dir) => {
    try {
      return (await sdk.appFiles.list(dir || undefined)).items;
    } catch {
      return [];
    }
  };
  /** The hourglass, while it searches or loads (as NeoRAGEx shows it). */
  const busy = (on) => $('stage').classList.toggle('busy', on);

  // ------------------------------------------------------------ the stage

  /** The 640 x 480 frontend fitted to the window (top to bottom, or side to side), sharp: drawn
   * at the next whole number of screen pixels per pixel, then shrunk to fit (see .view). The view
   * is first drawn at that size and only then shrunk, so the browser keeps the sharp drawing and
   * shrinks it as a picture instead of drawing the letters again at the uneven scale. */
  const SHARP = !new URLSearchParams(location.search).has('plain');
  const fit = () => {
    const scale = Math.max(0.1, Math.min(innerWidth / 640, innerHeight / 480));
    const view = $('view');
    if (!SHARP) {
      view.style.setProperty('--draw', String(scale));
      view.style.setProperty('--fit', '1');
      return;
    }
    const ratio = devicePixelRatio || 1;
    const draw = Math.max(1, Math.ceil(scale * ratio - 0.001)) / ratio;
    view.style.willChange = 'auto';
    view.style.setProperty('--draw', String(draw));
    view.style.setProperty('--fit', '1');
    requestAnimationFrame(() => {
      view.style.willChange = 'transform';
      requestAnimationFrame(() => view.style.setProperty('--fit', String(scale / draw)));
    });
  };
  addEventListener('resize', fit);

  /** Each frame's outer box (x, y, width, height), measured from NeoRAGEx: the tube's outer
   * edges at x 5-215 and 225-635, y 5-310 (the list), 5-285 (the options) and 315-470. */
  const PANELS = [
    [5, 5, 211, 306],
    [225, 5, 411, 281],
    [5, 315, 211, 156],
    [225, 315, 411, 156],
  ];
  const TUBE = [
    [10, '--tube-1'],
    [8, '--tube-2'],
    [6, '--tube-3'],
    [4, '--tube-4'],
    [2, '--tube-5'],
  ];
  /** The frames: five nested strokes make the blue tube; each is traced from the panel's
   * bottom-left corner, along the bottom, up the right, back along the top and down the left,
   * all of them in the same two seconds. Each title is written once its trace has gone past
   * it (the trace crosses the top bar from right to left, so at the title's left end). */
  function frames() {
    const svg = $('frames');
    const titles = [...document.querySelectorAll('.panel .title')];
    PANELS.forEach(([x, y, w, h], i) => {
      const [px, py, pw, ph] = [x + 5, y + 5, w - 10, h - 10];
      const length = 2 * (pw + ph);
      for (const [width, color] of TUBE) {
        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.setAttribute('d', `M${px} ${py + ph} H${px + pw} V${py} H${px} Z`);
        path.setAttribute('fill', 'none');
        path.setAttribute('stroke', `var(${color})`);
        path.setAttribute('stroke-width', String(width));
        // Square ends: the trace starts and ends at the bottom-left corner, and a square end
        // fills that corner as the trace reaches it, as the joins fill the other three.
        path.setAttribute('stroke-linecap', 'square');
        // The dash starts a little before the path (where nothing is drawn), so its square end
        // shows no dot at the corner before the trace begins.
        path.style.strokeDasharray = `${length} ${length + 20}`;
        path.style.strokeDashoffset = String(length + 10);
        svg.append(path);
      }
      const past = pw + ph + (pw - 15);
      titles[i]?.style.setProperty('--at', `${Math.round((past / length) * TRACE_MS)}ms`);
    });
  }
  /** NeoRAGEx's opening: the picture, the frames traced, then everything in them. A click or a
   * key skips it. */
  function intro() {
    const stage = $('stage');
    stage.classList.add('drawing');
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      stage.classList.add('shown');
      // Drawn whole, no longer dashed: a dash ends square at the corner it started from, and
      // left that bottom-left corner bitten.
      for (const path of $('frames').querySelectorAll('path')) {
        path.style.animation = 'none';
        path.style.strokeDasharray = 'none';
        path.style.strokeDashoffset = '0';
      }
      for (const title of document.querySelectorAll('.panel .title')) title.style.transition = 'none';
      removeEventListener('pointerdown', finish, true);
      removeEventListener('keydown', finish, true);
    };
    setTimeout(finish, SHOWN_MS);
    addEventListener('pointerdown', finish, true);
    addEventListener('keydown', finish, true);
  }

  // ------------------------------------------------------------ events

  const EVENTS = 9;
  function event(text, bad = false) {
    const box = $('events');
    box.append(Object.assign(document.createElement('div'), { textContent: text, className: bad ? 'bad' : '' }));
    while (box.childElementCount > EVENTS) box.firstElementChild.remove();
  }

  // ------------------------------------------------------------ the library

  const setOf = (file) => file.replace(/\.zip$/i, '').toLowerCase();

  /** Looks for the ROMs again, saying so as NeoRAGEx's Import does. */
  async function scan() {
    busy(true);
    event(t('events.searching'));
    const items = await listed(ROMS);
    const snaps = new Map();
    for (const it of await listed('snaps')) if (/\.png$/i.test(it.name)) snaps.set(it.name.slice(0, -4).toLowerCase(), `snaps/${it.name}`);
    hasBios = items.some((it) => it.kind === 'file' && it.name.toLowerCase() === BIOS);
    const was = games[pick]?.set;
    // As NeoRAGEx's list: every game it knows, the ones without their ROM in grey; a zip it
    // does not know is listed too, by its file name.
    const found = new Map(
      items
        .filter((it) => it.kind === 'file' && /\.zip$/i.test(it.name) && it.name.toLowerCase() !== BIOS)
        .map((it) => [setOf(it.name), it.name]),
    );
    const sets = new Set([...Object.keys(GAMES), ...found.keys()]);
    games = [...sets]
      .map((set) => {
        const file = found.get(set) ?? null;
        const [title, year, maker] = GAMES[set] ?? [file.replace(/\.zip$/i, ''), null, null];
        return { set, file, path: file ? `${ROMS}/${file}` : null, have: !!file, title, year, maker, known: set in GAMES, snap: snaps.get(set) ?? null };
      })
      .sort((a, b) => a.title.localeCompare(b.title));
    pick = games.findIndex((g) => g.have && g.set === was);
    if (pick < 0) pick = games.findIndex((g) => g.have);
    top = 0;
    render();
    busy(false);
    const have = games.filter((g) => g.have).length;
    event(t('events.found', { n: have }));
    if (!have) event(t('events.noRoms', { path: shortWhere() }));
    event(hasBios ? t('events.biosFound') : t('events.biosMissing'), !hasBios);
    if (pick >= 0) choose(pick, true);
    else preview();
  }

  function render() {
    const list = $('games');
    list.replaceChildren();
    games.forEach((g, i) => {
      const li = document.createElement('li');
      li.role = 'option';
      li.textContent = g.title;
      li.classList.toggle('have', g.have);
      li.setAttribute('aria-selected', String(i === pick));
      li.addEventListener('click', () => choose(i));
      li.addEventListener('dblclick', () => games[i].have && play(i));
      list.append(li);
    });
    scrollTo(top);
    listTitle();
  }
  const listTitle = () => ($('listTitle').textContent = t('panels.games', { found: games.filter((g) => g.have).length, known: Object.keys(GAMES).length }));

  function choose(i, quiet = false) {
    // As NeoRAGEx: a game without its ROM is not chosen (a click on it does nothing).
    if (i < 0 || i >= games.length || !games[i].have) return;
    if (i === pick && !quiet) return;
    pick = i;
    for (const [k, li] of [...$('games').children].entries()) li.setAttribute('aria-selected', String(k === i));
    if (i < top) scrollTo(i);
    else if (i >= top + ROWS) scrollTo(i - ROWS + 1);
    preview();
    if (!quiet) about(games[i]);
  }
  /** What the events say about the chosen game. */
  function about(g) {
    const needsBios = g.known && !window.NEO_NOT_NEOGEO.has(g.set) && !hasBios;
    event([g.title, g.year, g.maker].filter(Boolean).join(', '));
    if (!g.have) event(t('events.missing', { file: `${g.set}.zip` }), true);
    else if (needsBios) event(t('events.needsBios'), true);
    else if (!g.known) event(t('events.unverified'));
  }

  const thumbs = new Map(); // snap path → object URL
  async function picture(game) {
    if (!game?.snap) return null;
    if (!thumbs.has(game.snap)) thumbs.set(game.snap, read(game.snap, 'image/png').then((b) => URL.createObjectURL(b)).catch(() => null));
    return thumbs.get(game.snap);
  }
  async function preview() {
    const g = games[pick];
    const snap = $('snap');
    const url = await picture(g);
    if (games[pick] !== g) return;
    snap.hidden = !url;
    if (url) snap.src = url;
  }

  // ------------------------------------------------------------ the scroll bar

  const most = () => Math.max(0, games.length - ROWS);
  function scrollTo(line) {
    top = Math.max(0, Math.min(most(), line));
    $('games').scrollTop = top * ROW;
    const room = $('track').clientHeight - THUMB;
    $('thumb').style.top = `${most() ? Math.round((top / most()) * room) : 0}px`;
  }
  $('games').addEventListener('wheel', (e) => {
    e.preventDefault();
    scrollTo(top + Math.sign(e.deltaY) * 3);
  }, { passive: false });
  /** Holding an arrow (or the track) keeps it going, as a scroll bar does. */
  const repeat = (step) => {
    step();
    let timer = setTimeout(function again() {
      step();
      timer = setTimeout(again, 50);
    }, 350);
    const stopIt = () => {
      clearTimeout(timer);
      removeEventListener('pointerup', stopIt);
    };
    addEventListener('pointerup', stopIt);
  };
  for (const arrow of document.querySelectorAll('.scroll .arrow'))
    arrow.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      repeat(() => scrollTo(top + Number(arrow.dataset.step)));
    });
  $('track').addEventListener('pointerdown', (e) => {
    if (e.target === $('thumb')) return;
    e.preventDefault();
    const below = e.offsetY > $('thumb').offsetTop;
    repeat(() => scrollTo(top + (below ? ROWS : -ROWS)));
  });
  $('thumb').addEventListener('pointerdown', (e) => {
    e.preventDefault();
    const thumb = $('thumb');
    thumb.setPointerCapture(e.pointerId);
    const scale = $('stage').getBoundingClientRect().height / 480;
    const from = e.clientY;
    const at = thumb.offsetTop;
    const room = $('track').clientHeight - THUMB;
    const move = (m) => room > 0 && scrollTo(Math.round(((at + (m.clientY - from) / scale) / room) * most()));
    const up = () => {
      thumb.removeEventListener('pointermove', move);
      thumb.removeEventListener('pointerup', up);
    };
    thumb.addEventListener('pointermove', move);
    thumb.addEventListener('pointerup', up);
  });

  // ------------------------------------------------------------ playing

  async function play(i = pick) {
    const g = games[i];
    if (!g) return event(t('events.selectFirst'));
    if (!g.have) return event(t('events.missing', { file: `${g.set}.zip` }), true);
    if (playing === g) return;
    await stop();
    choose(i, true);
    playing = g;
    paused = false;
    busy(true);
    event(t('events.loading', { game: g.title }));
    try {
      const [rom, bios] = await Promise.all([read(g.path), hasBios ? read(`${ROMS}/${BIOS}`) : null]);
      if (playing !== g) return;
      // The canvas needs its size while the emulator starts: shown, but not seen yet.
      const game = $('game');
      game.style.visibility = 'hidden';
      game.hidden = false;
      emu = await window.Nostalgist.launch({
        element: $('canvas'),
        core: 'fbneo',
        rom: { fileName: g.file, fileContent: rom },
        bios: bios ? [{ fileName: BIOS, fileContent: bios }] : [],
        resolveCoreJs: () => new URL('core/fbneo_libretro.js', location.href).href,
        resolveCoreWasm: () => new URL('core/fbneo_libretro.wasm', location.href).href,
        retroarchConfig: retroarch(),
        retroarchCoreConfig: { 'fbneo-neogeo-mode': settings.system },
      });
      if (playing !== g) return stop();
      game.style.visibility = '';
      busy(false);
      $('canvas').focus();
      started = performance.now();
      event(t('events.playing', { game: g.title }));
    } catch (e) {
      emu = null;
      playing = null;
      busy(false);
      $('game').hidden = true;
      $('game').style.visibility = '';
      event(t('events.failed', { error: e.message }), true);
    }
  }

  async function stop() {
    if (!emu && !playing) return;
    const was = emu;
    emu = null;
    playing = null;
    paused = false;
    busy(false);
    try {
      was?.exit({ removeCanvas: false });
    } catch {}
    $('game').hidden = true;
    $('games').focus();
  }

  function pause() {
    if (!emu) return;
    paused = !paused;
    paused ? emu.pause() : emu.resume();
    event(paused ? t('events.paused') : t('events.resumed'));
  }

  /** A picture of the game now, kept beside its zip: its preview from then on. */
  async function capture(g = playing) {
    if (!emu || !g) return;
    try {
      const blob = await emu.screenshot();
      const path = `snaps/${g.set}.png`;
      await sdk.appFiles.writeBytes(path, await toBase64(blob));
      thumbs.set(path, Promise.resolve(URL.createObjectURL(blob)));
      g.snap = path;
      preview();
    } catch (e) {
      event(t('events.shotFailed', { error: e.message }), true);
    }
  }
  async function saveState() {
    if (!emu || !playing) return;
    try {
      const { state } = await emu.saveState();
      await sdk.appFiles.writeBytes(`saves/${playing.set}.state`, await toBase64(state));
      event(t('events.saved', { game: playing.title }));
    } catch (e) {
      event(t('events.saveFailed', { error: e.message }), true);
    }
  }
  async function loadState() {
    if (!emu || !playing) return;
    try {
      await emu.loadState(await read(`saves/${playing.set}.state`));
      event(t('events.loaded', { game: playing.title }));
    } catch {
      event(t('events.noSave'), true);
    }
  }
  // A picture for a game that has none, once it has played a while.
  setInterval(() => {
    if (emu && playing && !playing.snap && !paused && performance.now() - started > SNAP_AFTER_MS) capture();
  }, 1000);

  const fullscreen = () =>
    Promise.resolve(document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.()).catch((e) =>
      event(t('events.fullscreenFailed', { error: e.message }), true),
    );

  // ------------------------------------------------------------ the folder, the background

  /** A folder of the app's as the person sees it in Files: App Files/Neo Arcade/<name>. */
  const folderOf = (name) => {
    const at = where.indexOf('/App Files/');
    return `${at >= 0 ? where.slice(at + 1) : where || 'App Files/Neo Arcade'}/${name}`;
  };
  const shortWhere = () => folderOf(ROMS);
  /** Copies the zips the person picks into roms/, then looks for the ROMs again. */
  async function addRoms() {
    const picked = await sdk.dialog.openFile({ title: t('dialogs.addRoms'), types: [{ label: t('dialogs.romsType'), extensions: ['zip'] }], multiple: true });
    const files = Array.isArray(picked) ? picked : picked ? [picked] : [];
    if (!files.length) return;
    let copied = 0;
    busy(true);
    for (const file of files) {
      try {
        event(t('events.adding', { name: file.name }));
        const response = await fetch(await sdk.files.streamUrl(file.path));
        if (!response.ok) throw new Error(String(response.status));
        await sdk.appFiles.writeBytes(`${ROMS}/${file.name}`, await toBase64(await response.blob()));
        copied++;
      } catch (e) {
        event(t('events.addFailed', { name: file.name, error: e.message }), true);
      }
    }
    busy(false);
    if (copied) await scan();
  }

  /** The picture behind the frontend: the person's skin.png in the app's folder (Misc > Pick
   * background), else the app's own skin.jpg, unless taken off (Misc > No background): black. */
  const SKIN = 'skin.png';
  const OWN_SKIN = 'skin.jpg';
  async function loadBackground() {
    const bg = $('bg');
    if ((await sdk.storage.get('skin').catch(() => null)) === 'off') return bg.classList.remove('picture');
    const names = new Set((await listed('')).filter((it) => it.kind === 'file').map((it) => it.name.toLowerCase()));
    const file = names.has(SKIN) ? SKIN : names.has(OWN_SKIN) ? OWN_SKIN : null;
    if (!file) return bg.classList.remove('picture');
    try {
      const url = URL.createObjectURL(await read(file, file === SKIN ? 'image/png' : 'image/jpeg'));
      bg.style.setProperty('--picture', `url("${url}")`);
      bg.classList.add('picture');
    } catch {
      bg.classList.remove('picture');
    }
  }
  /** A picture the person picks, made skin.png (whatever it was, PNG from here on). */
  async function pickBackground() {
    const file = await sdk.dialog.openFile({ title: t('dialogs.background'), types: [{ label: t('dialogs.images'), extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'] }] });
    const one = Array.isArray(file) ? file[0] : file;
    if (!one) return;
    try {
      const response = await fetch(await sdk.files.streamUrl(one.path));
      if (!response.ok) throw new Error(String(response.status));
      const picture = await createImageBitmap(await response.blob());
      const canvas = Object.assign(document.createElement('canvas'), { width: picture.width, height: picture.height });
      canvas.getContext('2d').drawImage(picture, 0, 0);
      const png = await new Promise((done, fail) => canvas.toBlob((b) => (b ? done(b) : fail(new Error('PNG'))), 'image/png'));
      await sdk.appFiles.writeBytes(SKIN, await toBase64(png));
      await sdk.storage.remove('skin');
      await loadBackground();
      event(t('events.background', { name: one.name }));
    } catch (e) {
      event(t('events.backgroundFailed', { error: e.message }), true);
    }
  }
  async function noBackground() {
    await sdk.storage.set('skin', 'off');
    await loadBackground();
    event(t('events.noBackground'));
  }

  // ------------------------------------------------------------ the options panel

  /** Each page as NeoRAGEx draws them: the main menu; menus of pages (a title and choices);
   * and pages of settings (a title, rows of a label and its value between ◄ ►, Back). Every
   * setting is a real one: applied at once, or (`later`) from the next game. */
  const changed = () => (saveSettings(), applyView(), show(page));
  const cycle = (key, values) => (step) => {
    const at = values.indexOf(settings[key]);
    settings[key] = values[(at + step + values.length) % values.length];
    changed();
  };
  const yesNo = (key) => ({
    value: () => t(settings[key] ? 'values.yes' : 'values.no'),
    values: () => [t('values.yes'), t('values.no')],
    change: () => ((settings[key] = !settings[key]), changed()),
  });
  const PAGES = {
    main: () => ({
      choices: [
        ['menu.controls', () => show('controls')],
        ['menu.directories', () => show('directories')],
        ['menu.video', () => show('video')],
        ['menu.audio', () => show('audio')],
        ['menu.machine', () => show('machine')],
        ['menu.misc', () => show('misc')],
      ],
    }),
    controls: () => ({
      title: 'menu.controls',
      choices: [
        ['menu.keyboard', () => show('keyboard')],
        ['menu.hotkeys', () => show('hotkeys')],
        ['menu.backToMain', () => show('main'), false],
      ],
    }),
    keyboard: () => ({ title: 'menu.keyboard', keyboard: true, back: 'controls' }),
    hotkeys: () => ({
      title: 'menu.hotkeys',
      rows: ['back', 'save', 'pause', 'load', 'rescan', 'fullscreen', 'shot'].map((k) => ({ label: t(`hotkeys.${k}`) })),
      back: 'controls',
    }),
    directories: () => ({
      title: 'menu.directories',
      rows: [
        { label: t('rows.romsPath'), text: shortWhere() },
        { label: t('rows.snapsPath'), text: folderOf('snaps') },
        { label: t('rows.savesPath'), text: folderOf('saves') },
        { label: t('rows.openFolder'), action: () => sdk.appFiles.open(ROMS).catch((e) => event(t('events.folderFailed', { error: e.message }), true)) },
        { label: t('rows.addRoms'), action: addRoms },
      ],
      back: 'main',
    }),
    video: () => ({
      title: 'menu.video',
      rows: [
        { label: t('rows.smooth'), ...yesNo('smooth'), later: true },
        { label: t('rows.scanlines'), ...yesNo('scanlines') },
        {
          label: t('rows.fullscreen'),
          value: () => t(settings.fullscreen ? 'values.yes' : 'values.no'),
          values: () => [t('values.yes'), t('values.no')],
          change: () => {
            settings.fullscreen = !settings.fullscreen;
            changed();
            tellOpenFullscreen();
            if (settings.fullscreen !== !!document.fullscreenElement) fullscreen();
          },
        },
        {
          label: t('rows.aspect'),
          value: () => t(settings.aspect === 'fill' ? 'values.aspectFill' : 'values.aspect43'),
          values: () => [t('values.aspect43'), t('values.aspectFill')],
          change: cycle('aspect', ['4:3', 'fill']),
        },
      ],
      back: 'main',
    }),
    audio: () => ({
      title: 'menu.audio',
      rows: [
        { label: t('rows.volume'), slider: 'volume', later: true },
        { label: t('rows.sound'), ...yesNo('sound'), later: true },
      ],
      back: 'main',
    }),
    machine: () => ({
      title: 'menu.machine',
      rows: [
        {
          label: t('rows.system'),
          value: () => t({ MVS: 'values.arcade', AES: 'values.console', UNIBIOS: 'values.unibios' }[settings.system]),
          values: () => [t('values.arcade'), t('values.console'), t('values.unibios')],
          change: cycle('system', ['MVS', 'AES', 'UNIBIOS']),
          later: true,
        },
      ],
      back: 'main',
    }),
    misc: () => ({
      title: 'menu.misc',
      rows: [
        {
          label: t('rows.language'),
          value: () => en.language?.[language] ?? language.toUpperCase(),
          values: () => LANGUAGES.map((code) => en.language?.[code] ?? code.toUpperCase()),
          change: (step) => setLanguage(LANGUAGES[(LANGUAGES.indexOf(language) + step + LANGUAGES.length) % LANGUAGES.length]),
        },
        { label: t('rows.pickBackground'), action: pickBackground },
        { label: t('rows.noBackground'), action: noBackground },
        { label: t('rows.compatible'), action: () => sdk.dialog.alert(t('dialogs.compatibleTitle'), t('dialogs.compatible')) },
        { label: t('rows.about'), action: showAbout },
      ],
      back: 'main',
    }),
  };

  /** The About box, as WebPC's own apps show it (Minesweeper's): a dialog of its own page, with the
   * desktop's frame (this window is skinned, its dialogs would be too). */
  const VERSION = '0.4.0';
  const showAbout = () => {
    try {
      sdk.window.open({ page: 'about.html', title: t('about.title'), width: 340, height: 300, modal: true, skinned: false, props: { language, version: VERSION } });
    } catch (e) {
      event(e.message, true);
    }
  };
  const el = (tag, className, text) => Object.assign(document.createElement(tag), { className, textContent: text ?? '' });
  /** NeoRAGEx's click, heard only when a choice of a menu is picked (sfx/click.wav); not with
   * Sound off. */
  const CLICK = new Audio('sfx/click.wav');
  CLICK.preload = 'auto';
  const click = () => {
    if (!settings.sound) return;
    const sound = CLICK.cloneNode();
    sound.play().catch(() => {});
  };
  /** A choice of a menu, at a line of the panel (the stage's y of its capitals). One that opens
   * a page (`rise`) does it as NeoRAGEx: the rest of the panel goes at once, the choice (white
   * again) rises to the title's line at about 20 px every 25 ms, then the page shows. Back and
   * Back to main change at once. */
  const TITLE_Y = 21;
  const RISE_PX_PER_MS = 0.7;
  let rising = false;
  const choice = (label, action, y, rise = false) => {
    const b = el('button', 'choice', label);
    b.style.top = `${y}px`;
    b.addEventListener('click', () => {
      if (rising) return;
      click();
      if (!rise || y <= TITLE_Y) return action();
      rising = true;
      const menu = $('menu');
      for (const other of [...menu.children]) if (other !== b) other.remove();
      b.classList.add('rising');
      b.style.transition = `top ${Math.round((y - TITLE_Y) / RISE_PX_PER_MS)}ms linear`;
      requestAnimationFrame(() => (b.style.top = `${TITLE_Y}px`));
      const done = () => {
        rising = false;
        action();
      };
      b.addEventListener('transitionend', done, { once: true });
    });
    return b;
  };
  let waitingKey = null; // the key setup's cell waiting for a key

  function show(id) {
    page = id;
    waitingKey = null;
    const spec = PAGES[id]();
    const menu = $('menu');
    menu.replaceChildren();
    menu.dataset.page = id;
    if (spec.title) menu.append(el('div', 'page-title', t(spec.title)));
    if (spec.choices) {
      // The main menu starts at its top; a menu of pages under its title.
      const first = spec.title ? 81 : 50;
      spec.choices.forEach(([word, action, rise = true], i) => menu.append(choice(t(word), action, first + i * 30, rise)));
    }
    let backAt = 248;
    if (spec.rows) {
      const n = spec.rows.length;
      const first = n >= 9 ? 64 : n >= 7 ? 84 : 104;
      spec.rows.forEach((row, i) => menu.append(settingRow(row, first + i * 20)));
      if (spec.rows.some((r) => r.later)) {
        const note = el('div', 'row row-note', t('events.nextGame'));
        note.style.top = `${first + n * 20 + 10}px`;
        menu.append(note);
      }
      if (n === 8) backAt = 264;
    }
    if (spec.keyboard) keyboardPage(menu);
    if (spec.back) menu.append(choice(t('menu.back'), () => show(spec.back), backAt));
  }

  /** A row of settings: its label, and its value between ◄ ► (a click on either changes it), a
   * slider, a plain text, or a row that does something when clicked. */
  function settingRow(row, y) {
    const line = el('div', 'row');
    line.style.top = `${y}px`;
    if (row.action) {
      const b = el('button', 'row-action', row.label);
      b.addEventListener('click', row.action);
      line.append(b);
      return line;
    }
    line.append(el('span', 'row-label', row.later ? `${row.label} *` : row.label));
    if (row.text !== undefined) line.append(el('span', 'row-text', row.text));
    else if (row.slider) line.append(slider(row.slider));
    else if (row.value) {
      const value = el('span', 'row-value');
      const left = el('button', 'arrow', '◄');
      const right = el('button', 'arrow', '►');
      left.addEventListener('click', () => row.change(-1));
      right.addEventListener('click', () => row.change(1));
      // As NeoRAGEx's: ◄ always in its column, ► fixed past the longest value the row can
      // show, the value centered between them; the arrows never move as the value changes.
      const shown = el('span', 'value', row.value());
      const longest = Math.max(...(row.values?.() ?? [row.value()]).map((v) => [...v].length));
      shown.style.width = `${longest * 8}px`;
      value.append(left, shown, right);
      line.append(value);
    }
    return line;
  }
  /** NeoRAGEx's volume: MIN ◄ a line with its block ► MAX; a click on the line puts it there. */
  function slider(key) {
    const wrap = el('span', 'slider');
    const set = (v) => {
      settings[key] = Math.max(0, Math.min(10, v));
      changed();
    };
    const left = el('button', 'arrow', '◄');
    const right = el('button', 'arrow', '►');
    left.addEventListener('click', () => set(settings[key] - 1));
    right.addEventListener('click', () => set(settings[key] + 1));
    const line = el('span', 'slider-line');
    const knob = el('span', 'slider-knob');
    knob.style.left = `${Math.round((settings[key] / 10) * 81)}px`;
    line.append(knob);
    line.addEventListener('click', (e) => set(Math.round((e.offsetX / line.clientWidth) * 10)));
    wrap.append(el('span', 'slider-end', t('values.min')), left, line, right, el('span', 'slider-end', t('values.max')));
    return wrap;
  }
  /** NeoRAGEx's keyboard setup: both players in two columns; a click on a key waits for the new one. */
  function keyboardPage(menu) {
    for (const [player, n, column] of [['p1', 1, 0], ['p2', 2, 1]]) {
      KEYS.forEach((k, i) => {
        const line = el('div', `row key-row col-${column}`);
        line.style.top = `${51 + i * 15}px`;
        line.append(el('span', 'row-label', `${t('rows.player', { n })} ${t(`rows.${k}`)}`));
        const b = el('button', 'key-value', keyName(settings.keys[player][k]));
        b.addEventListener('click', () => {
          for (const other of menu.querySelectorAll('.key-value.waiting')) {
            other.classList.remove('waiting');
            other.textContent = other.dataset.name;
          }
          b.dataset.name = b.textContent;
          b.classList.add('waiting');
          b.textContent = t('rows.pressKey');
          waitingKey = { player, key: k };
        });
        line.append(b);
        menu.append(line);
      });
    }
  }
  addEventListener(
    'keydown',
    (e) => {
      if (!waitingKey || emu) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.key !== 'Escape') {
        const retro = RETRO(e.code);
        if (retro) {
          settings.keys[waitingKey.player][waitingKey.key] = retro;
          saveSettings();
        }
      }
      show(page);
    },
    true,
  );

  $('launch').addEventListener('click', () => play());
  $('import').addEventListener('click', () => scan());
  $('exit').addEventListener('click', () => sdk.close());

  // ------------------------------------------------------------ keys

  $('games').addEventListener('keydown', (e) => {
    const steps = { ArrowDown: 1, ArrowUp: -1, PageDown: ROWS, PageUp: -ROWS };
    // Keys move among the games whose ROM is there (the others cannot be chosen).
    const playable = games.map((g, i) => (g.have ? i : -1)).filter((i) => i >= 0);
    const at = playable.indexOf(pick);
    if (e.key in steps) {
      e.preventDefault();
      if (playable.length) choose(playable[Math.max(0, Math.min(playable.length - 1, (at < 0 ? 0 : at) + steps[e.key]))]);
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      if (playable.length) choose(e.key === 'Home' ? playable[0] : playable[playable.length - 1]);
    } else if (e.key === 'Enter') play();
    else if (e.key.length === 1 && /\S/.test(e.key)) {
      // A letter jumps to the next game there that starts with it.
      const k = e.key.toLowerCase();
      const starts = playable.filter((i) => games[i].title.toLowerCase().startsWith(k));
      const i = starts.find((i) => i > pick) ?? starts[0];
      if (i !== undefined) choose(i);
    }
  });
  addEventListener('keydown', (e) => {
    if (e.key === 'F5') {
      e.preventDefault();
      if (!emu) scan();
      return;
    }
    if (e.key === 'F11') {
      e.preventDefault();
      return fullscreen();
    }
    if (!emu) return;
    const keys = { F2: saveState, F3: pause, F4: loadState, F12: () => capture() };
    if (e.key in keys) {
      e.preventDefault();
      keys[e.key]();
    } else if (e.key === 'Escape' && !document.fullscreenElement) {
      e.preventDefault();
      stop();
    }
  });

  // ------------------------------------------------------------ Cass

  sdk.actions.register('play', {
    description: 'Plays a game of the library. Say which.',
    params: { game: 'the game\'s name, for example "Metal Slug" or "kof98"' },
    run: async ({ game }) => {
      const q = String(game ?? '').toLowerCase();
      const i = games.findIndex((g) => g.have && (g.set === q || g.title.toLowerCase().includes(q)));
      if (i < 0) return `"${game}" is not in the library`;
      play(i);
      return `playing ${games[i].title}`;
    },
  });
  sdk.actions.register('stop', { description: 'Stops the game.', params: {}, run: () => (stop(), 'stopped') });
  sdk.actions.register('list', {
    description: 'Which games the library has.',
    params: {},
    run: () => (games.some((g) => g.have) ? games.filter((g) => g.have).map((g) => g.title).join(', ') : 'the library is empty'),
  });

  // ------------------------------------------------------------ start

  fit();
  frames();
  intro();
  /** Full screen from the start (Video > Full screen): the desktop takes it in the click that
   * opens the app (SDK 1.55, the manifest's window.fullscreen and what this says). A desktop older
   * than that gets it on the first click or key here (the browser allows it only then). */
  const tellOpenFullscreen = () => sdk.window?.setOpenFullscreen?.(settings.fullscreen).catch(() => {});
  const fullscreenOnFirstTouch = () => {
    if (sdk.window?.setOpenFullscreen) return;
    const go = () => {
      removeEventListener('pointerdown', go, true);
      removeEventListener('keydown', go, true);
      if (settings.fullscreen && !document.fullscreenElement) fullscreen();
    };
    addEventListener('pointerdown', go, true);
    addEventListener('keydown', go, true);
  };
  sdk.ready.then(async () => {
    await initLanguage();
    await loadSettings();
    tellOpenFullscreen();
    fullscreenOnFirstTouch();
    // As NeoRAGEx opens its events (the processor, then the sound device), with what the
    // browser can tell: its processor's cores and whether it can play sound.
    if (navigator.hardwareConcurrency) event(t('events.cpu', { n: navigator.hardwareConcurrency }));
    event(window.AudioContext || window.webkitAudioContext ? t('events.audio') : t('events.noAudio'), !(window.AudioContext || window.webkitAudioContext));
    event(t('events.ready'));
    where = await sdk.appFiles.folder().catch(() => '');
    await loadBackground();
    await scan();
    $('games').focus();
  });
})();
