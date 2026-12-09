// Neo Arcade: the zips in its own folder (App Files/Neo Arcade/roms, where the person drops
// them or Import copies them), played by FinalBurn Neo (Nostalgist runs RetroArch's FBNeo
// core, served from this app's folder: it works offline). The frontend is the RAGE theme
// (NeoRAGEx's): the game list, the options, a preview of the chosen game (snaps/<set>.png,
// taken after a while of play) and the events. A game plays over the whole window; Esc
// brings the frontend back. Saved games go to saves/. Neo Geo games need neogeo.zip, the
// BIOS, in roms/ too.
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

  let where = ''; // the app's folder, to say where the ROMs go
  let games = []; // { set, file, path, title, year, maker, known, snap }
  let pick = -1;
  let top = 0; // the first line the list shows
  let hasBios = false;
  let emu = null; // the running Nostalgist
  let playing = null; // the game it plays
  let paused = false;
  let started = 0;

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
      return (await sdk.appFiles.list(dir)).items;
    } catch {
      return [];
    }
  };

  // ------------------------------------------------------------ the stage

  /** The 640 x 480 frontend fitted to the window. */
  const fit = () => {
    const scale = Math.min(innerWidth / 640, innerHeight / 480);
    $('stage').style.setProperty('--scale', String(scale > 0 ? scale : 1));
  };
  addEventListener('resize', fit);

  const PANELS = [
    [5, 5, 210, 300],
    [228, 5, 407, 278],
    [5, 315, 210, 153],
    [228, 315, 407, 153],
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
        path.style.strokeDasharray = String(length);
        path.style.strokeDashoffset = String(length);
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
      for (const path of $('frames').querySelectorAll('path')) {
        path.style.animation = 'none';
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

  async function scan() {
    const items = await listed(ROMS);
    const snaps = new Map();
    for (const it of await listed('snaps')) if (/\.png$/i.test(it.name)) snaps.set(it.name.slice(0, -4).toLowerCase(), `snaps/${it.name}`);
    hasBios = items.some((it) => it.kind === 'file' && it.name.toLowerCase() === BIOS);
    const was = games[pick]?.set;
    games = items
      .filter((it) => it.kind === 'file' && /\.zip$/i.test(it.name) && it.name.toLowerCase() !== BIOS)
      .map((it) => {
        const set = setOf(it.name);
        const [title, year, maker] = GAMES[set] ?? [it.name.replace(/\.zip$/i, ''), null, null];
        return { set, file: it.name, path: `${ROMS}/${it.name}`, title, year, maker, known: set in GAMES, snap: snaps.get(set) ?? null };
      })
      .sort((a, b) => a.title.localeCompare(b.title));
    pick = games.length ? Math.max(0, games.findIndex((g) => g.set === was)) : -1;
    top = 0;
    render();
    event(`${games.length} ${games.length === 1 ? 'juego' : 'juegos'} en ${shortWhere()}`);
    event(hasBios ? 'BIOS: neogeo.zip encontrado' : 'BIOS: falta neogeo.zip (los juegos de Neo Geo lo necesitan)', !hasBios);
    if (pick >= 0) choose(pick, true);
    else preview();
  }

  function render() {
    const list = $('games');
    list.replaceChildren();
    if (!games.length) {
      list.append(Object.assign(document.createElement('li'), { className: 'note', textContent: `Copia tus ROMs (zip) y neogeo.zip a ${shortWhere()}, o usa IMPORTAR.` }));
    } else {
      games.forEach((g, i) => {
        const li = document.createElement('li');
        li.role = 'option';
        li.textContent = g.title;
        li.setAttribute('aria-selected', String(i === pick));
        li.addEventListener('click', () => choose(i));
        li.addEventListener('dblclick', () => play(i));
        list.append(li);
      });
    }
    scrollTo(top);
    title();
  }
  const title = () => ($('listTitle').textContent = `JUEGOS (${pick + 1}/${games.length})`);

  function choose(i, quiet = false) {
    if (i < 0 || i >= games.length) return;
    if (i === pick && !quiet) return;
    pick = i;
    for (const [k, li] of [...$('games').children].entries()) li.setAttribute('aria-selected', String(k === i));
    if (i < top) scrollTo(i);
    else if (i >= top + ROWS) scrollTo(i - ROWS + 1);
    title();
    preview();
    if (!quiet) about(games[i]);
  }
  /** What the events say about the chosen game. */
  function about(g) {
    const needsBios = g.known && !window.NEO_NOT_NEOGEO.has(g.set) && !hasBios;
    event([g.title, g.year, g.maker].filter(Boolean).join(', '));
    if (needsBios) event('Este juego necesita neogeo.zip', true);
    else if (!g.known) event('Sin verificar: puede que FinalBurn Neo no lo conozca');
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
    if (!g || playing === g) return;
    await stop();
    choose(i, true);
    playing = g;
    paused = false;
    event(`Cargando ${g.title}...`);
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
        retroarchConfig: { input_exit_emulator: 'nul', input_menu_toggle: 'nul', video_smooth: false },
      });
      if (playing !== g) return stop();
      game.style.visibility = '';
      $('canvas').focus();
      started = performance.now();
      event(`Jugando ${g.title} (Esc: volver al menú)`);
    } catch (e) {
      emu = null;
      playing = null;
      $('game').hidden = true;
      $('game').style.visibility = '';
      event(`No arrancó: ${e.message}`, true);
    }
  }

  async function stop() {
    if (!emu && !playing) return;
    const was = emu;
    emu = null;
    playing = null;
    paused = false;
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
    event(paused ? 'En pausa (F3 para seguir)' : 'Jugando');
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
      event(`No se guardó la captura: ${e.message}`, true);
    }
  }
  async function saveState() {
    if (!emu || !playing) return;
    try {
      const { state } = await emu.saveState();
      await sdk.appFiles.writeBytes(`saves/${playing.set}.state`, await toBase64(state));
      event(`Partida guardada: ${playing.title}`);
    } catch (e) {
      event(`No se guardó la partida: ${e.message}`, true);
    }
  }
  async function loadState() {
    if (!emu || !playing) return;
    try {
      await emu.loadState(await read(`saves/${playing.set}.state`));
      event(`Partida cargada: ${playing.title}`);
    } catch {
      event('No hay partida guardada de este juego.', true);
    }
  }
  // A picture for a game that has none, once it has played a while.
  setInterval(() => {
    if (emu && playing && !playing.snap && !paused && performance.now() - started > SNAP_AFTER_MS) capture();
  }, 1000);

  const fullscreen = () =>
    Promise.resolve(document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.()).catch((e) =>
      event(`Pantalla completa no disponible: ${e.message}`, true),
    );

  // ------------------------------------------------------------ importing, the folder

  /** Where the ROMs go, as the person sees it in Files: App Files/Neo Arcade/roms. */
  const shortWhere = () => {
    const at = where.indexOf('/App Files/');
    return `${at >= 0 ? where.slice(at + 1) : where || 'App Files/Neo Arcade'}/${ROMS}`;
  };
  /** Copies the zips the person picks into roms/. */
  async function importRoms() {
    const picked = await sdk.dialog.openFile({ title: 'Importar ROMs', types: [{ label: 'ROMs (zip)', extensions: ['zip'] }], multiple: true });
    const files = Array.isArray(picked) ? picked : picked ? [picked] : [];
    if (!files.length) return;
    let copied = 0;
    for (const file of files) {
      try {
        event(`Importando ${file.name}...`);
        const response = await fetch(await sdk.files.streamUrl(file.path));
        if (!response.ok) throw new Error(String(response.status));
        await sdk.appFiles.writeBytes(`${ROMS}/${file.name}`, await toBase64(await response.blob()));
        copied++;
      } catch (e) {
        event(`No se importó ${file.name}: ${e.message}`, true);
      }
    }
    if (copied) await scan();
  }
  async function directories() {
    const choice = await sdk.dialog.message({
      title: 'Directorios',
      text: `Las ROMs (zip) y el BIOS neogeo.zip van en:\n${shortWhere()}\n\nLas capturas en snaps/ y las partidas guardadas en saves/, en la misma carpeta de la app.`,
      icon: 'info',
      buttons: [
        { label: 'Abrir carpeta', value: 'open', default: true },
        { label: 'Volver a leer', value: 'scan' },
        { label: 'Cerrar', value: null, cancel: true },
      ],
    });
    if (choice === 'open') sdk.appFiles.open(ROMS).catch((e) => event(`No se abrió la carpeta: ${e.message}`, true));
    if (choice === 'scan') scan();
  }

  // ------------------------------------------------------------ the background

  /** The person's own picture behind the frontend: copied into theme/ under a new name each time
   * (the app's folder is written, never emptied) and remembered by name; none, the theme's. */
  async function loadBackground() {
    const bg = $('bg');
    const name = await sdk.storage.get('background').catch(() => null);
    if (!name) return bg.classList.remove('picture');
    try {
      const url = URL.createObjectURL(await read(`theme/${name}`));
      bg.style.setProperty('--picture', `url("${url}")`);
      bg.classList.add('picture');
    } catch {
      bg.classList.remove('picture');
    }
  }
  async function background() {
    const choice = await sdk.dialog.message({
      title: 'Fondo',
      text: 'Elige una imagen para el fondo del menú, o vuelve al fondo de Neo Arcade.',
      icon: 'question',
      buttons: [
        { label: 'Elegir imagen...', value: 'pick', default: true },
        { label: 'Fondo de Neo Arcade', value: 'theme' },
        { label: 'Cancelar', value: null, cancel: true },
      ],
    });
    if (choice === 'pick') {
      const file = await sdk.dialog.openFile({ title: 'Fondo', types: [{ label: 'Imágenes', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'] }] });
      const one = Array.isArray(file) ? file[0] : file;
      if (!one) return;
      try {
        const response = await fetch(await sdk.files.streamUrl(one.path));
        if (!response.ok) throw new Error(String(response.status));
        const name = `background-${Date.now()}.${one.name.split('.').pop().toLowerCase()}`;
        await sdk.appFiles.writeBytes(`theme/${name}`, await toBase64(await response.blob()));
        await sdk.storage.set('background', name);
        await loadBackground();
        event(`Fondo: ${one.name}`);
      } catch (e) {
        event(`No se cambió el fondo: ${e.message}`, true);
      }
    } else if (choice === 'theme') {
      await sdk.storage.remove('background');
      await loadBackground();
      event('Fondo: el de Neo Arcade');
    }
  }

  // ------------------------------------------------------------ the options

  const info = (title, text) => sdk.dialog.alert(title, text);
  const OPTIONS = [
    ['Controles', () => info('Controles', 'Mover: flechas\nBotones A B C D: Z X A S\nStart: Enter\nMoneda: Shift derecho\n\nJugando: Esc vuelve al menú, F2 guarda la partida, F4 la carga, F3 pausa, F12 toma una captura, F11 pantalla completa.\n\nUn control (gamepad) conectado funciona solo.')],
    ['Directorios', directories],
    ['Pantalla completa', fullscreen],
    ['Fondo', background],
    ['ROMs compatibles', () => info('ROMs compatibles', 'Sets de FinalBurn Neo (versión de noviembre de 2025): cada juego un zip con su nombre de set (mslug.zip, kof98.zip). Lo más sencillo es un set "non-merged": cada zip trae todo lo suyo. En un set "split", un clon necesita el zip de su juego padre en la misma carpeta.\n\nNeo Geo: neogeo.zip del mismo set, junto a los juegos. Sets recientes de MAME suelen servir para Neo Geo; si uno no arranca, es que su zip no es el que FinalBurn Neo espera.')],
    ['Acerca de', () => info('Neo Arcade', 'Juegos de Neo Geo y maquinitas con tus propias ROMs.\n\nEmulación: FinalBurn Neo (libretro), licencia no comercial; corre con Nostalgist (MIT). Las ROMs y el BIOS no se incluyen: son de sus dueños.\n\nTema RAGE: el frontend de NeoRAGEx, con letras pixel art propias.')],
  ];
  for (const [label, action] of OPTIONS) {
    const button = Object.assign(document.createElement('button'), { textContent: label });
    button.addEventListener('click', action);
    $('menu').append(button);
  }
  $('launch').addEventListener('click', () => play());
  $('import').addEventListener('click', importRoms);
  $('exit').addEventListener('click', () => sdk.close());

  // ------------------------------------------------------------ keys

  $('games').addEventListener('keydown', (e) => {
    const steps = { ArrowDown: 1, ArrowUp: -1, PageDown: ROWS, PageUp: -ROWS };
    if (e.key in steps) {
      e.preventDefault();
      choose(Math.max(0, Math.min(games.length - 1, pick + steps[e.key])));
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      choose(e.key === 'Home' ? 0 : games.length - 1);
    } else if (e.key === 'Enter') play();
    else if (e.key.length === 1 && /\S/.test(e.key)) {
      // A letter jumps to the next game that starts with it.
      const k = e.key.toLowerCase();
      const from = games.findIndex((g, i) => i > pick && g.title.toLowerCase().startsWith(k));
      const i = from >= 0 ? from : games.findIndex((g) => g.title.toLowerCase().startsWith(k));
      if (i >= 0) choose(i);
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
    description: 'Pone a jugar un juego de la biblioteca. Dile cuál.',
    params: { game: 'el nombre del juego, por ejemplo "Metal Slug" o "kof98"' },
    run: async ({ game }) => {
      const q = String(game ?? '').toLowerCase();
      const i = games.findIndex((g) => g.set === q || g.title.toLowerCase().includes(q));
      if (i < 0) return `no tengo "${game}" en la biblioteca`;
      play(i);
      return `jugando ${games[i].title}`;
    },
  });
  sdk.actions.register('stop', { description: 'Detiene el juego.', params: {}, run: () => (stop(), 'detenido') });
  sdk.actions.register('list', {
    description: 'Qué juegos hay en la biblioteca.',
    params: {},
    run: () => (games.length ? games.map((g) => g.title).join(', ') : 'la biblioteca está vacía'),
  });

  // ------------------------------------------------------------ start

  fit();
  frames();
  render();
  intro();
  event('FinalBurn Neo listo');
  sdk.ready.then(async () => {
    where = await sdk.appFiles.folder().catch(() => '');
    await loadBackground();
    await scan();
    $('games').focus();
  });
})();
