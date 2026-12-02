// Julekalender: from 1 to 24 December the page gets one new "thing" per day,
// and they stack up. Every day is an entry in DAYS with a title and a start(s)
// that switches it on. Everything a day adds goes through `s` (see scope()),
// which is what lets it be switched off again.
//
// Testing: open the page from a file or localhost (or add ?test) to get a
// panel for stepping through the days. ?dag=7 pretends it is 7 December,
// ?kun=7 shows only day 7.
;(() => {
  const root = document.documentElement;
  const main = document.querySelector("main");
  const params = new URLSearchParams(location.search);
  const year = new Date().getFullYear();

  /* ---------- Small helpers ---------- */

  const rand = (min, max) => min + Math.random() * (max - min);
  const pick = (list) => list[Math.floor(Math.random() * list.length)];
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  };

  // Only ever used with markup written in this file, never with visitor input
  const html = (markup) => {
    const template = document.createElement("template");
    template.innerHTML = markup.trim();
    return template.content.firstElementChild;
  };

  const button = (label, onClick, className = "kal-b") => {
    const node = el("button", className, label);
    node.type = "button";
    node.addEventListener("click", onClick);
    return node;
  };

  const store = {
    get(key) {
      try { return localStorage.getItem(key) } catch { return null }
    },
    set(key, value) {
      try { localStorage.setItem(key, value) } catch {}
    },
  };

  // Everything a day switches on is registered here, so stop() can undo it all
  function scope() {
    const cleanups = [];
    const timers = new Set();
    return {
      add(node, parent = layer) {
        parent.append(node);
        cleanups.push(() => node.remove());
        return node;
      },
      timeout(fn, ms) {
        const id = setTimeout(() => {
          timers.delete(id);
          fn();
        }, ms);
        timers.add(id);
        return id;
      },
      interval(fn, ms) {
        const id = setInterval(fn, ms);
        cleanups.push(() => clearInterval(id));
      },
      on(target, type, fn) {
        target.addEventListener(type, fn);
        cleanups.push(() => target.removeEventListener(type, fn));
      },
      cleanup(fn) {
        cleanups.push(fn);
      },
      stop() {
        timers.forEach(clearTimeout);
        timers.clear();
        cleanups.splice(0).reverse().forEach((fn) => fn());
      },
    };
  }

  // Overlays live in the layer, on top of the page. It ignores clicks, except
  // on the things that are meant to be clicked.
  const layer = el("div", "kal-layer");

  // The small interactive cards live in the dock: a column on the right on
  // wide screens, a section below the countdown on narrow ones.
  const dock = el("aside", "kal-dock");
  dock.setAttribute("aria-label", "Julekalenderens luker");
  const dockLeft = el("div");
  const dockRight = el("div");
  dock.append(dockLeft, dockRight);
  // Straight after the countdown, so on phones the cards come before the text
  main.after(dock);
  document.body.append(layer);

  function card(s, day, title) {
    const box = el("section", "kal-card");
    box.dataset.day = day;
    box.append(el("h2", "", title));
    const side = day <= 10 ? dockLeft : dockRight;
    const after = [...side.children].find((other) => Number(other.dataset.day) > day);
    side.insertBefore(box, after ?? null);
    s.cleanup(() => box.remove());
    return box;
  }

  // A puff of emoji flying out from a point
  function burst(x, y, emojis, count = 12) {
    for (let i = 0; i < count; i++) {
      const bit = el("span", "kal-bit", pick(emojis));
      bit.style.left = `${x}px`;
      bit.style.top = `${y}px`;
      layer.append(bit);
      const angle = rand(0, Math.PI * 2);
      const distance = rand(60, 180);
      bit.animate(
        [
          { transform: "translate(-50%, -50%) scale(0.4)", opacity: 1 },
          {
            transform: `translate(calc(-50% + ${Math.cos(angle) * distance}px), calc(-50% + ${Math.sin(angle) * distance + 60}px)) scale(1) rotate(${rand(-180, 180)}deg)`,
            opacity: 0,
          },
        ],
        { duration: rand(700, 1300), easing: "ease-out" }
      ).onfinish = () => bit.remove();
    }
  }

  // Pop-ups (cookie banner, grinch test, paywall) share the same spot, so only
  // one shows at a time, which keeps the countdown visible. The newest day's
  // pop-up goes first. One that is ignored steps aside after a while and lets
  // the next have a go.
  const waiting = []; // [node, rank, prepare], highest rank first
  let showing = null;
  let showingRank = 0;
  let patience;

  function openPopup(node, rank = 0, prepare) {
    if (!node.isConnected || showing === node) return;

    if (showing) {
      const queued = waiting.findIndex(([other]) => other === node);
      if (queued >= 0) waiting.splice(queued, 1);
      const behind = waiting.findIndex(([, otherRank]) => otherRank < rank);
      waiting.splice(behind < 0 ? waiting.length : behind, 0, [node, rank, prepare]);
      // Something newer than what is showing takes over straight away
      if (rank > showingRank) stepAside();
      else waitPatiently();
      return;
    }

    prepare?.();
    showing = node;
    showingRank = rank;
    node.classList.add("is-open");
    if (waiting.length) waitPatiently();
  }

  // The one showing goes to the back of the queue
  function stepAside() {
    clearTimeout(patience);
    patience = null;
    showing.classList.remove("is-open");
    waiting.push([showing, showingRank]);
    showing = null;
    setTimeout(showNext, 450);
  }

  function waitPatiently() {
    patience ??= setTimeout(() => {
      patience = null;
      if (showing && waiting.length) stepAside();
    }, 12000);
  }

  function showNext() {
    while (waiting.length && !showing) openPopup(...waiting.shift());
  }

  // Someone who is busy with a pop-up is not ignoring it
  layer.addEventListener("click", (event) => {
    if (!patience || !showing?.contains(event.target)) return;
    clearTimeout(patience);
    patience = null;
    if (waiting.length) waitPatiently();
  });

  function closePopup(node) {
    node.classList.remove("is-open");
    const queued = waiting.findIndex(([other]) => other === node);
    if (queued >= 0) waiting.splice(queued, 1);
    if (showing !== node) return;
    showing = null;
    clearTimeout(patience);
    patience = null;
    setTimeout(showNext, 600);
  }

  // Things you do around the page become news in the ticker (day 7). There is
  // one headline per key: a new one with the same key replaces the old. They
  // are remembered, so a ticker that starts later still gets them.
  let announce = null;
  const reported = new Map();
  function news(key, headline) {
    if (reported.get(key) === headline) return;
    reported.set(key, headline);
    announce?.(key, headline);
  }

  // How many times the page has been opened today, this time included. Kept
  // in the browser only.
  let visits;
  function visitsToday() {
    if (visits) return visits;
    const today = new Date().toDateString();
    const [day, count] = (store.get("nissens-notater") ?? "").split("|");
    visits = day === today ? Number(count) + 1 || 1 : 1;
    store.set("nissens-notater", `${today}|${visits}`);
    return visits;
  }

  const daysLeft = () => Number(document.querySelector('[data-unit="days"]').textContent) || 0;

  /* ---------- The days ---------- */

  const DAYS = {
    1: {
      title: "Snøen laver ned",
      start(s) {
        const canvas = s.add(el("canvas", "kal-canvas kal-snow"));
        const ctx = canvas.getContext("2d");
        let width, height, frameId;
        let flakes = [];
        let last = performance.now();

        const newFlake = (anywhere) => ({
          x: rand(0, width),
          y: anywhere ? rand(0, height) : -5,
          radius: rand(1, 3.2),
          speed: rand(20, 60),
          sway: rand(0, Math.PI * 2),
          alpha: rand(0.4, 0.95),
        });

        const resize = () => {
          const ratio = Math.min(window.devicePixelRatio || 1, 2);
          width = window.innerWidth;
          height = window.innerHeight;
          canvas.width = width * ratio;
          canvas.height = height * ratio;
          ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
          // Fewer flakes on small screens
          const count = Math.round(Math.min(140, (width * height) / 9000));
          flakes = Array.from({ length: count }, () => newFlake(true));
        };

        const frame = (time) => {
          const seconds = Math.min(0.05, (time - last) / 1000);
          last = time;
          ctx.clearRect(0, 0, width, height);
          ctx.fillStyle = "#fff";
          for (const flake of flakes) {
            flake.y += flake.speed * seconds;
            flake.sway += seconds;
            flake.x += Math.sin(flake.sway) * 12 * seconds;
            if (flake.y > height + 5) Object.assign(flake, newFlake(false));
            ctx.globalAlpha = flake.alpha;
            ctx.beginPath();
            ctx.arc(flake.x, flake.y, flake.radius, 0, Math.PI * 2);
            ctx.fill();
          }
          frameId = requestAnimationFrame(frame);
        };

        resize();
        s.on(window, "resize", resize);
        frameId = requestAnimationFrame(frame);
        s.cleanup(() => cancelAnimationFrame(frameId));
      },
    },

    2: {
      title: "Lyslenken henges opp",
      start(s) {
        const row = s.add(el("div", "kal-lys"));
        const fill = () => {
          const count = Math.ceil(window.innerWidth / 56) + 1;
          row.replaceChildren(...Array.from({ length: count }, () => el("span")));
        };
        fill();
        s.on(window, "resize", fill);
      },
    },

    3: {
      title: "Nissen titter fram",
      dated: true,
      start(s) {
        const markup = `
          <button type="button" class="kal-nisse" aria-label="Nissen">
            <svg viewBox="0 0 100 110" width="84" height="92" aria-hidden="true">
              <path d="M12 110C12 86 30 80 50 80s38 6 38 30z" fill="#c8102e" />
              <ellipse cx="50" cy="56" rx="25" ry="21" fill="#f3c9a5" />
              <path d="M25 58c-3 26 10 42 25 42s28-16 25-42c-8 11-42 11-50 0z" fill="#e7e5e4" />
              <path d="M50 70c-8-5-17-3-21 4 7 6 16 5 21-1 5 6 14 7 21 1-4-7-13-9-21-4z" fill="#fff" />
              <circle cx="50" cy="66" r="5.5" fill="#e59f86" />
              <g class="kal-nisse-eyes" fill="#2a0a12"><circle cx="41" cy="58" r="2.6" /><circle cx="59" cy="58" r="2.6" /></g>
              <path d="M23 46C24 18 44 3 64 8c14 4 23 15 26 30l-7 1c-3-9-8-13-13-13 5 6 7 13 7 20z" fill="#d91c3c" />
              <rect x="19" y="40" width="62" height="13" rx="6.5" fill="#fff" />
              <circle cx="87" cy="41" r="7" fill="#fff" />
              <g transform="rotate(8 74 88)">
                <rect x="58" y="72" width="32" height="36" rx="2" fill="#fff7d6" stroke="#cbb26a" stroke-width="1.5" />
                <path d="M63 81h22M63 87h22M63 93h14" stroke="#9c8a55" stroke-width="1.5" stroke-linecap="round" />
              </g>
              <circle cx="60" cy="97" r="7" fill="#8f0d22" />
              <g class="kal-nisse-pen">
                <path d="M71 98l13-15" stroke="#f59e0b" stroke-width="4" stroke-linecap="round" />
                <circle cx="84" cy="84" r="6.5" fill="#8f0d22" />
              </g>
            </svg>
          </button>`;

        // He is not just peeking, he is taking notes. Catch him and he drops
        // the latest one. Each note is [text, points]: plus counts towards
        // snill, minus towards slem.
        const visit = visitsToday();
        let away = 0;
        s.on(document, "visibilitychange", () => document.hidden && away++);
        const time = () => new Date().toLocaleTimeString("nb-NO", { hour: "2-digit", minute: "2-digit" });
        const times = (n, one, many) => `${n} ${n === 1 ? one : many}`;

        // What the page can see for itself
        const facts = [
          () =>
            visit === 1
              ? ["Første besøk i dag. Jeg følger med likevel.", 0]
              : visit <= 5
                ? [`${["Andre", "Tredje", "Fjerde", "Femte"][visit - 2]} besøk i dag. Har visst ikke noe annet å gjøre.`, 0]
                : [`${visit}. besøk i dag. Dette begynner å bli et mønster.`, -1],
          () => ["Klikket på meg. Uhøflig.", -1],
          () => {
            const now = new Date();
            const hour = now.getHours();
            const weekday = now.getDay() >= 1 && now.getDay() <= 5;
            if (hour < 6) return [`Våken kl. ${time()}. Burde sove.`, -1];
            if (weekday && hour >= 8 && hour < 16) return [`På nett kl. ${time()}. Midt i arbeidstiden.`, -1];
            if (hour >= 22) return [`Kl. ${time()}. Burde pusset tennene nå.`, 0];
            return [`Kl. ${time()}. Ser på en nedtelling. Helt frivillig.`, 1];
          },
          () =>
            window.matchMedia("(pointer: coarse)").matches
              ? ["Sitter på mobilen. Later som om det er viktig.", 0]
              : ["Sitter foran en stor skjerm. Later som om det er jobb.", -1],
          () => {
            const minutes = Math.floor(performance.now() / 60000);
            return minutes < 1
              ? ["Kom nettopp. Stirrer allerede på nedtellingen.", 0]
              : [`Har stirret på nedtellingen i ${times(minutes, "minutt", "minutter")}.`, 1];
          },
          () => away > 0 && [`Byttet fane ${times(away, "gang", "ganger")}. Kom tilbake hver gang.`, 1],
          () =>
            window.matchMedia("(prefers-color-scheme: dark)").matches
              ? ["Har mørk modus på. Har noe å skjule.", -1]
              : ["Bruker lys modus. Modig.", 1],
          () => [`Vet at det er ${times(daysLeft(), "dag", "dager")} igjen. Sjekker likevel.`, 1],
          () => !/^(nb|nn|no)\b/i.test(navigator.language) && ["Nettleseren snakker ikke norsk. Notert.", 0],
        ];

        // What has been going on in the other luker, by news key
        const deeds = {
          pepperkake() {
            const baked = document.querySelectorAll(".kal-pepperkake").length - 1;
            return baked > 0 && [`Har bakt ${times(baked, "pepperkakemann", "pepperkakemenn")}. Ingen ba om det.`, -1];
          },
          pepperkaker: () => ["Godtok alle pepperkaker uten å lese vilkårene.", -1],
          "pepperkaker-nei": () => ["Prøvde å takke nei til pepperkaker. Hvem gjør sånt?", -1],
          julebrus: (headline) => [`Kjøpte ${headline.includes("Brun") ? "brun" : "rød"} julebrus på topp. Notert.`, 0],
          middag: () => ["Stemte på julemiddagen. Halve familien er skuffet.", 0],
          whamageddon: () => ["Røk ut av Whamageddon. Svak karakter.", -1],
          nissegpt: () => ["Spurte en chatbot om julen. Jeg sto rett her.", -1],
          mandel: (headline) =>
            headline.startsWith("Mandelen") ? ["Fant mandelen. Mistenkelig flaks.", 0] : ["Fant ikke mandelen. Skyldte på grøten.", -1],
          gris: () => ["Jaget en marsipangris rundt på skjermen.", -1],
          grinch: () => ["Måtte bevise at man ikke er en grinch. Det sier sitt.", 0],
          kø: () => ["Stilte seg i kø for julaften. Som om den blir utsolgt.", 1],
          premium: () => ["Prøvde å betale med pepperkaker.", -1],
        };
        const noted = new Set();
        let catches = 0;
        let notes = 0;
        let score = 0;

        function nextNote() {
          // Fresh gossip from the other luker first, then his own observations
          for (const [key, headline] of reported) {
            if (noted.has(key) || !deeds[key]) continue;
            const note = deeds[key](headline);
            if (!note) continue;
            noted.add(key);
            return note;
          }
          while (facts.length) {
            const note = facts.shift()();
            if (note) return note;
          }
          return [`Tatt på fersken ${catches} ganger. Jeg noterer det også.`, 0];
        }

        const page = html(`<div class="kal-notat" role="status"><strong></strong><p></p><span></span></div>`);
        const [heading, text, stamp] = page.children;
        // On the page itself and not in the layer, to end up above the cards
        s.add(page, document.body);
        let fade;

        function caught(nisse) {
          catches++;
          if (catches % 5 === 0) {
            const nice = score >= 0;
            heading.textContent = `Foreløpig dom etter ${notes} notater`;
            text.textContent = nice ? "Under tvil. Kan omgjøres uten varsel." : "Kan ankes innen julaften.";
            stamp.textContent = nice ? "Snill" : "Slem";
            news("nisse", `Nissens liste lekket: Bruker står oppført som ${nice ? "snill – «under tvil»" : "slem – varsler anke"}`);
          } else {
            const [note, points] = nextNote();
            notes++;
            score += points;
            heading.textContent = `Nissens notater · nr. ${notes}`;
            text.textContent = note;
            stamp.textContent = "";
            if (catches === 1) news("nisse", "Nissen tatt i å spionere på nettbruker – Nordpolen kaller det «rutine»");
          }

          // The page lands just above him (below, if he hangs from the top),
          // along the same edge, so it stays clear of the countdown
          const box = nisse.getBoundingClientRect();
          const w = page.offsetWidth / 2 + 8;
          const h = page.offsetHeight / 2 + 8;
          const above = box.top - h;
          page.style.left = `${clamp(box.left + box.width / 2, w, innerWidth - w)}px`;
          page.style.top = `${nisse.dataset.edge === "top" || above < h ? box.bottom + h : above}px`;
          page.classList.add("is-shown");
          clearTimeout(fade);
          fade = s.timeout(() => page.classList.remove("is-shown"), 6500);
        }

        // One nisse to begin with, and one more for every week that passes
        const count = clamp(1 + Math.floor((shownDay() - 3) / 7), 1, 4);
        const edges = ["bottom", "right", "left", "top"];

        for (let i = 0; i < count; i++) {
          const nisse = html(markup);
          nisse.addEventListener("click", () => {
            caught(nisse);
            hide();
          });
          nisse.dataset.edge = edges[i];
          // The ones at the sides go on the page itself, above the cards that
          // fill the sides of wide screens
          const side = edges[i] === "left" || edges[i] === "right";
          nisse.classList.toggle("is-over", side);
          s.add(nisse, side ? document.body : layer);

          let pending;
          const wait = (fn, ms) => {
            clearTimeout(pending);
            pending = s.timeout(fn, ms);
          };
          const peek = () => {
            nisse.style.setProperty("--at", `${rand(side ? 22 : 10, 78)}%`);
            nisse.classList.add("is-up");
            wait(hide, 3200);
          };
          // Also runs when he is clicked: caught, so he ducks straight away
          function hide() {
            nisse.classList.remove("is-up");
            wait(peek, rand(4000, 9000));
          }
          wait(peek, 800 + i * 1300);
        }
      },
    },

    4: {
      title: "Adventslysene tennes",
      dated: true,
      start(s) {
        // The fourth Sunday of Advent is the last Sunday before Christmas Day
        const now = calendarNow();
        const fourth = new Date(now.getFullYear(), 11, 24);
        fourth.setDate(24 - fourth.getDay());
        const lit = [21, 14, 7, 0].filter((daysBefore) => {
          const sunday = new Date(fourth);
          sunday.setDate(fourth.getDate() - daysBefore);
          return now >= sunday;
        }).length;

        const row = el("div", "kal-advent");
        row.title = lit ? `${lit}. søndag i advent` : "Advent";
        for (let i = 0; i < 4; i++) {
          const candle = el("span", i < lit ? "is-lit" : "");
          // The ones lit first have burned the longest
          candle.style.height = `${i < lit ? 44 - (lit - i - 1) * 7 : 44}px`;
          row.append(candle);
        }
        s.add(row);
      },
    },

    5: {
      title: "Pepperkakemannen går tur",
      start(s) {
        const markup = `
          <button type="button" class="kal-pepperkake" aria-label="Pepperkakemannen">
            <svg viewBox="0 0 60 72" width="50" height="60" aria-hidden="true">
              <g stroke="#b5651d" stroke-width="10" stroke-linecap="round" fill="#b5651d">
                <line x1="22" y1="29" x2="7" y2="24" /><line x1="38" y1="29" x2="53" y2="24" />
                <line x1="25" y1="46" x2="19" y2="64" /><line x1="35" y1="46" x2="41" y2="64" />
                <rect x="21" y="23" width="18" height="24" rx="7" stroke-width="4" />
                <circle cx="30" cy="13" r="10" stroke-width="3" />
              </g>
              <g stroke="#fff" stroke-width="2" stroke-linecap="round" fill="none">
                <path d="M25 16q5 4 10 0" /><path d="M8 20v8M52 20v8M15 61l8 3M37 64l8-3" />
              </g>
              <circle cx="26" cy="11" r="1.5" fill="#fff" /><circle cx="34" cy="11" r="1.5" fill="#fff" />
              <circle cx="30" cy="31" r="2" fill="#e11d48" /><circle cx="30" cy="39" r="2" fill="#22c55e" />
            </svg>
          </button>`;
        // Across the page and back again, turning around at each end
        const route = [
          { transform: "translateX(-70px) scaleX(1)" },
          { transform: "translateX(100vw) scaleX(1)", offset: 0.499 },
          { transform: "translateX(100vw) scaleX(-1)", offset: 0.5 },
          { transform: "translateX(-70px) scaleX(-1)", offset: 0.999 },
          { transform: "translateX(-70px) scaleX(1)" },
        ];
        const most = 100;
        // The one news story about them, rewritten as they grow in number
        const milestones = [
          [100, "100 pepperkakemenn har erklært nettsiden som selvstendig stat"],
          [50, "50 pepperkakemenn: FHI ber folk slutte å klikke"],
          [25, "25 pepperkakemenn: Kommunen vurderer rundkjøring nederst på siden"],
          [10, "Ti pepperkakemenn har stiftet fagforening – krever mer melis"],
          [5, "Fem pepperkakemenn observert på samme nettside – bakeren nekter for alt"],
          [2, "Pepperkakemann har fått en tvilling – ingen vet hvem som bakte ham"],
        ];
        const walks = new Map(); // every pepperkakemann and his walk

        const hop = (walker) =>
          walker.firstElementChild.animate(
            [{ transform: "none" }, { transform: "translateY(-70px) rotate(20deg)", offset: 0.4 }, { transform: "none" }],
            { duration: 600, easing: "ease-out" }
          );

        function bake(parent, turned) {
          const walker = s.add(html(markup));
          const duration = parent ? rand(20000, 46000) : 34000;
          const walk = walker.animate(route, { duration, iterations: Infinity });
          walks.set(walker, walk);
          walker.addEventListener("click", () => multiply(walker));
          if (!parent) return;

          // Hops out of the parent, where the parent is. Turned around, that
          // is as far into the way back as the parent has left of the way out.
          const from = walks.get(parent);
          const done = (Number(from.currentTime) / from.effect.getTiming().duration) % 1;
          walk.currentTime = (turned ? 1 - done : done) * duration;
          const size = rand(0.7, 1.15);
          walker.firstElementChild.setAttribute("width", 50 * size);
          walker.firstElementChild.setAttribute("height", 60 * size);
          walker.tabIndex = -1;
          hop(walker);
        }

        function multiply(parent) {
          const room = most - walks.size;
          if (room <= 0) return hop(parent);
          // The more there are, the more each click bakes
          const batch = Math.min(room, walks.size < 25 ? 1 : walks.size < 50 ? 2 : 3);
          for (let i = 0; i < batch; i++) bake(parent, i % 2 === 0);
          const milestone = milestones.find(([count]) => walks.size >= count);
          if (milestone) news("pepperkake", milestone[1]);
        }

        bake();
      },
    },

    6: {
      title: "Vi bruker pepperkaker",
      start(s) {
        const banner = html(`
          <div class="kal-sheet kal-cookie" role="dialog" aria-label="Pepperkaker">
            <p><b>Vi bruker pepperkaker 🍪</b><span></span></p>
            <div class="kal-buttons">
              <button type="button" class="kal-b" data-a="all">Godta alle pepperkaker</button>
              <button type="button" class="kal-b is-quiet" data-a="some">Kun nødvendige pepperkaker</button>
            </div>
          </div>`);
        const text = banner.querySelector("span");
        const some = banner.querySelector('[data-a="some"]');
        let returned = false;
        let nagged = false;

        const show = (message) =>
          openPopup(banner, 6, () => {
            text.textContent = message;
            some.textContent = "Kun nødvendige pepperkaker";
            nagged = false;
          });
        const close = () => {
          closePopup(banner);
          if (returned) return;
          // It comes back once. Of course it does.
          returned = true;
          s.timeout(() => show("Vi har oppdatert pepperkakevilkårene våre. Igjen. Du må godta på nytt."), 45000);
        };

        banner.addEventListener("click", (event) => {
          const action = event.target.dataset.a;
          if (action === "all") {
            const box = banner.getBoundingClientRect();
            burst(box.left + box.width / 2, box.top, ["🍪"], 14);
            news("pepperkaker", "Bruker godtok alle pepperkaker uten å lese vilkårene");
            close();
          }
          if (action === "some") {
            if (nagged) return close();
            nagged = true;
            news("pepperkaker-nei", "Bruker forsøkte å takke nei til pepperkaker – ble nektet");
            text.textContent = "Alle pepperkaker er nødvendige.";
            some.textContent = "Greit, alle da";
          }
        });

        s.add(banner);
        s.cleanup(() => closePopup(banner));
        s.timeout(() => show("For å gi deg en bedre jul bruker vi pepperkaker. Noen er nødvendige, resten er bare gode."), 1200);
      },
    },

    7: {
      title: "Siste nytt fra Nordpolen",
      start(s) {
        const headlines = [
          "Nissen bekrefter: Han har sett søkehistorikken din",
          "Ribbesvoren ble ikke sprø – familie i krise",
          "Nissen erstatter alvene med AI-agenter: – De trenger ikke gløgg",
          "Mann (34) fant mandelen for tredje år på rad, anklages for juks",
          "Julebrus-forhandlingene brøt sammen: Rød og brun fortsatt uenige",
          "Konsulent lot AI skrive ønskelisten – fikk 40 sider og et veikart",
          "Ekspert: – Helt normalt å høre på julemusikk siden oktober",
          "Pepperkakehus kollapset – ingen marsipangriser kom til skade",
          "Rudolf krever tariffavtale før julaften",
          "Onkel har allerede sagt «da var den julen over» – det er fortsatt desember",
        ];
        const ticker = el("div", "kal-ticker");
        const track = el("div", "kal-ticker-track");
        // Two identical halves after each other, so the loop has no seam
        const halves = [el("div"), el("div")];
        const put = (headline, index = -1) =>
          halves.map((half) => half.insertBefore(el("span", "", headline), half.children[index] ?? null));
        headlines.forEach((headline) => put(headline));
        const shown = new Map(); // news key -> its headline in each half
        reported.forEach((headline, key) => shown.set(key, put(headline)));
        track.append(...halves);
        ticker.append(el("strong", "", "Siste nytt"), track);
        s.add(ticker);
        root.classList.add("kal-has-ticker");
        s.cleanup(() => root.classList.remove("kal-has-ticker"));

        // One half scrolls past per round, at the same speed however many
        // headlines there are
        const speed = 90; // px per second
        const scroll = track.animate([{ transform: "none" }, { transform: "translateX(-50%)" }], { duration: 1, iterations: Infinity });
        let length; // of one half, in px
        const scrolled = () => ((Number(scroll.currentTime) / 1000) * speed) % length;
        const scrollFrom = (at) => {
          length = halves[0].offsetWidth;
          scroll.effect.updateTiming({ duration: (length / speed) * 1000 });
          scroll.currentTime = (at / speed) * 1000;
        };
        scrollFrom(0);

        // News goes in just right of what is on screen, so it scrolls into
        // view within seconds and nothing that is being read moves
        const where = (span) => span.offsetLeft - halves[0].offsetLeft;
        announce = (key, headline) => {
          let at = scrolled();
          const view = ticker.clientWidth;
          const old = shown.get(key);
          if (old) {
            const left = where(old[0]);
            const width = old[0].offsetWidth;
            if ((left < at + view && left + width > at) || left + length < at + view) {
              // The old headline is on screen: change its words where it is
              old.forEach((span) => (span.textContent = headline));
              if (left + width <= at) at += old[0].offsetWidth - width;
              return scrollFrom(at);
            }
            old.forEach((span) => span.remove());
            if (left < at) at -= width;
            length -= width;
          }
          const edge = (at + view) % length;
          const index = [...halves[0].children].findIndex((span) => where(span) >= edge);
          const spans = put(headline, index);
          shown.set(key, spans);
          if (where(spans[0]) < at) at += spans[0].offsetWidth;
          scrollFrom(at);
        };
        s.cleanup(() => (announce = null));
      },
    },

    8: {
      title: "Julebrus-børsen",
      start(s) {
        const box = card(s, 8, "Julebrus-børsen");
        const chart = html(`<svg class="kal-chart" viewBox="0 0 220 64" preserveAspectRatio="none" aria-hidden="true"><polyline data-team="rød" /><polyline data-team="brun" /></svg>`);
        const quotes = html(`<p class="kal-quotes"><span data-team="rød"></span><span data-team="brun"></span></p>`);
        const note = el("p", "kal-note", "✨ AI-analyse: Kjøp.");
        const row = el("div", "kal-buttons");
        box.append(chart, quotes, row, note);

        // Both start around 100 and wander. Then you buy one.
        const walk = () => {
          const values = [100];
          while (values.length < 40) values.push(values.at(-1) * (1 + rand(-0.04, 0.04)));
          return values;
        };
        const prices = { rød: walk(), brun: walk() };
        let bought = null;

        const draw = () => {
          const all = [...prices.rød, ...prices.brun];
          const low = Math.min(...all);
          const span = Math.max(...all) - low || 1;
          for (const [team, values] of Object.entries(prices)) {
            const points = values.map((value, i) => `${((i / 39) * 220).toFixed(1)},${(62 - ((value - low) / span) * 60).toFixed(1)}`);
            chart.querySelector(`[data-team="${team}"]`).setAttribute("points", points.join(" "));
            const now = values.at(-1);
            const change = Math.round(now - 100);
            quotes.querySelector(`[data-team="${team}"]`).textContent =
              `${team.toUpperCase()} ${now.toFixed(now < 1000 ? 1 : 0).replace(".", ",")} ${change < 0 ? "▼" : "▲"} ${change > 0 ? "+" : ""}${change} %`;
          }
        };

        s.interval(() => {
          for (const [team, values] of Object.entries(prices)) {
            const last = values.at(-1);
            // Whatever you buy crashes. The other one goes to the moon.
            const next = !bought
              ? last * (1 + rand(-0.04, 0.04))
              : team === bought
                ? Math.max(0.3, last * rand(0.5, 0.8))
                : Math.min(9999, last * rand(1.15, 1.5));
            values.push(next);
            values.shift();
          }
          draw();
        }, 700);
        draw();

        const buy = (team) => {
          bought = team;
          root.classList.toggle("kal-brun", team === "brun");
          row.replaceChildren(el("p", "", `Du kjøpte ${team} på topp. Handelen kan ikke angres.`));
          note.textContent = "✨ AI-analyse: Selg. Nei, vent. For sent.";
          s.timeout(() => (note.textContent = "✨ AI-analyse: Dette var umulig å forutse."), 6000);
          news("julebrus", `Julebrus-krakk: ${team === "brun" ? "Brun" : "Rød"} stuper etter at én bruker kjøpte seg inn`);
        };
        row.append(button("Kjøp rød", () => buy("rød")), button("Kjøp brun", () => buy("brun")));
        s.cleanup(() => root.classList.remove("kal-brun"));
      },
    },

    9: {
      title: "Julegenser på tallene",
      // All CSS: html.dag-9 .num gets a knitted pattern
      start() {},
    },

    10: {
      title: "Ribbe eller pinnekjøtt?",
      start(s) {
        const box = card(s, 10, "Ribbe eller pinnekjøtt?");
        const dishes = {
          Ribbe: {
            share: 48,
            fallout: ["Vestlandet har forlatt familiechatten.", "Bestemor har booket fly hjem til Bergen.", "Svoren ble ikke sprø likevel.", "Konklusjon: Det blir frossenpizza."],
            headline: "Middagskrise: Én stemme på ribbe splittet familie",
          },
          Pinnekjøtt: {
            share: 41,
            fallout: ["Østlandet har forlatt familiechatten.", "Onkel nekter å sende kålrabistappen.", "Noen sa «det smaker jo bare salt».", "Konklusjon: Det blir frossenpizza."],
            headline: "Middagskrise: Én stemme på pinnekjøtt splittet familie",
          },
          Lutefisk: {
            share: 3,
            fallout: ["Hele familien har forlatt familiechatten.", "Du er strøket fra arveoppgjøret.", "Baconet prøver å redde situasjonen. Det går ikke.", "Konklusjon: Du spiser alene."],
            headline: "Sjokkmåling: Noen stemte faktisk på lutefisk",
          },
          Frossenpizza: {
            share: 8,
            fallout: ["Stillhet i familiechatten.", "Bestefar spør hva en pizza er.", "Tenåringen i familien nikker anerkjennende.", "Konklusjon: Du hadde rett hele tiden."],
            headline: "Frossenpizza vinner julaften – tradisjonalister rasende",
          },
        };
        const caption = el("p", "kal-caption", "Norge akkurat nå (live)");
        const vote = el("div", "kal-vote");
        const feed = el("ol", "kal-feed");
        box.append(caption, vote, feed);
        let mine = null;

        const rows = Object.entries(dishes).map(([name, dish]) => {
          const row = button("", () => cast(name), "");
          const percent = el("span");
          row.append(el("span", "", name), percent);
          vote.append(row);
          return { name, dish, row, percent };
        });

        // The live numbers twitch a little. After your vote, yours is at zero.
        const show = () => {
          const shares = rows.map(({ name, dish }) => (name === mine ? 0 : Math.max(0.5, dish.share + rand(-2.5, 2.5))));
          const total = shares.reduce((sum, share) => sum + share, 0);
          rows.forEach(({ row, percent }, i) => {
            const share = (shares[i] / total) * 100;
            row.style.setProperty("--share", `${share}%`);
            percent.textContent = `${share.toFixed(1).replace(".", ",")} %`;
          });
        };
        show();
        s.interval(show, 1300);

        function cast(name) {
          if (mine) return;
          mine = name;
          vote.classList.add("is-voted");
          rows.forEach(({ name: other, row }) => {
            row.disabled = true;
            row.classList.toggle("is-mine", other === name);
          });
          caption.textContent = "Norge etter din stemme";
          show();

          const events = [`Stemme registrert: ${name.toLowerCase()}. Den kan ikke trekkes tilbake.`, "Alle andre byttet side da de så stemmen din.", ...dishes[name].fallout];
          events.forEach((event, i) =>
            s.timeout(() => {
              feed.append(el("li", "", event));
              if (feed.children.length > 3) feed.firstChild.remove();
            }, 400 + i * 1700)
          );
          s.timeout(() => news("middag", dishes[name].headline), 2500);
        }
      },
    },

    11: {
      title: "Varsler fra Nordpolen",
      start(s) {
        const messages = [
          ["💬", "Nissen", `la deg til i gruppechatten «Slemme barn ${year}»`],
          ["👩", "Mamma", "Har du kjøpt gave til tante Gerd? Hun kommer i år også."],
          ["📦", "Pakkesporing", "Pakken din er forsinket. Ny levering: 27. desember."],
          ["🏦", "Banken", "Uvanlig aktivitet på kortet ditt: 14 kjøp av marsipan."],
          ["📅", "Kalender", "Julebord i morgen. Du meldte deg på frivillig."],
          ["🎅", "Nissen", "Jeg ser at du er på nett. Rydd rommet ditt."],
          ["🔋", "Julestemning", "12 % igjen. Koble til gløgg."],
          ["📱", "Skjermtid", "Du har sett på denne nedtellingen i 4 timer denne uken."],
          ["👨", "Pappa", "Hvor ligger juletrefoten?"],
          ["🤖", "AI-agenten din", "Jeg har bestilt 400 juletrær på dine vegne. Si fra om det var feil."],
          ["📊", "Sjefen", "Kan vi få litt AI inn i julebordet?"],
          ["💬", "Jobbchatten", "«Hvem har brukt opp alle tokenene våre før jul?»"],
        ];
        const stack = s.add(el("div", "kal-notifs"));
        let next = Math.floor(rand(0, messages.length));

        const notify = () => {
          const [icon, from, text] = messages[next++ % messages.length];
          const note = html(`<button type="button" class="kal-notif"><i></i><span><b></b><small>nå</small><br><em></em></span></button>`);
          note.querySelector("i").textContent = icon;
          note.querySelector("b").textContent = from;
          note.querySelector("em").textContent = text;
          const remove = () => note.remove();
          note.addEventListener("click", remove);
          stack.append(note);
          s.timeout(remove, 6500);
          s.timeout(notify, rand(13000, 24000));
        };
        s.timeout(notify, 2000);
      },
    },

    12: {
      title: "Same procedure as last year",
      start(s) {
        s.add(el("span", "kal-rug", "🐅"));
        const butler = s.add(el("span", "kal-butler", "🤵"));
        const quote = s.add(el("span", "kal-quote", "Same procedure as last year?"));
        const duration = 11000;

        // He crosses the floor and trips over the tiger at the same spot. Every time.
        const walk = () => {
          const width = window.innerWidth;
          const trip = width / 2 - 30;
          butler.animate(
            [
              { transform: "translateX(-90px)", offset: 0 },
              { transform: `translateX(${trip - 40}px)`, offset: 0.44 },
              { transform: `translateX(${trip + 10}px) translateY(-22px) rotate(60deg)`, offset: 0.5 },
              { transform: `translateX(${trip + 55}px) rotate(-14deg)`, offset: 0.56 },
              { transform: `translateX(${trip + 90}px)`, offset: 0.61 },
              { transform: `translateX(${width + 90}px)`, offset: 1 },
            ],
            { duration, easing: "linear" }
          );
          s.timeout(() => quote.classList.add("is-on"), duration * 0.5);
          s.timeout(() => quote.classList.remove("is-on"), duration * 0.5 + 2600);
          s.timeout(walk, rand(20000, 32000));
        };
        s.timeout(walk, 600);
        s.cleanup(() => butler.getAnimations().forEach((animation) => animation.cancel()));
      },
    },

    13: {
      title: "Lucia",
      start(s) {
        // A crown of candles on the days
        s.add(el("span", "kal-crown", "🕯️🕯️🕯️🕯️"), document.querySelector(".unit"));

        // Now and then the lights go down and a procession walks through
        const dim = s.add(el("div", "kal-dim"));
        const train = el("div", "kal-lucia");
        // They walk left to right, so Lucia, with the crown, is the one furthest right
        const people = ["👧", "👦", "👧", "🧒", "👦", "👧", "👱‍♀️"];
        people.forEach((person, i) => {
          const figure = el("span", "", person);
          figure.prepend(el("i", "", i === people.length - 1 ? "🕯️🕯️🕯️" : "🕯️"));
          train.append(figure);
        });
        s.add(train);
        const duration = 20000;

        const chatter = [
          "Er vi framme snart?",
          "Jeg må tisse.",
          "Stearin i håret. Igjen.",
          "Hvem har lussekattene?",
          "Lyset mitt har gått ut.",
          "Mamma filmer. Smil.",
          "Kjolen er for lang!",
          "Ikke dytt. Jeg har åpen ild på hodet.",
          "Hvorfor må jeg alltid gå bakerst?",
        ];
        const talk = () => {
          const bubble = el("b", "", pick(chatter));
          pick([...train.children]).append(bubble);
          s.timeout(() => bubble.remove(), 2800);
        };

        const procession = () => {
          dim.classList.add("is-on");
          for (let at = 2500; at < duration - 4000; at += 2600) s.timeout(talk, at);
          train.animate(
            [{ transform: "translateX(-100%)" }, { transform: `translateX(${window.innerWidth}px)` }],
            { duration, easing: "linear" }
          );
          s.timeout(() => dim.classList.remove("is-on"), duration - 2000);
          s.timeout(procession, duration + rand(25000, 40000));
        };
        s.timeout(procession, 800);
        s.cleanup(() => train.getAnimations().forEach((animation) => animation.cancel()));
      },
    },

    14: {
      title: "Tallene har vært på julebord",
      // The swaying is CSS (html.dag-14 .num). This adds the hiccups.
      start(s) {
        const hiccup = () => {
          const box = pick([...document.querySelectorAll(".num")]).getBoundingClientRect();
          const bubble = s.add(el("span", "kal-hikk", "hikk!"));
          bubble.style.left = `${box.right - 8}px`;
          bubble.style.top = `${box.top}px`;
          s.timeout(() => bubble.remove(), 1400);
          s.timeout(hiccup, rand(2500, 6000));
        };
        s.timeout(hiccup, 1000);
      },
    },

    15: {
      title: "Whamageddon",
      dated: true,
      start(s) {
        const box = card(s, 15, "Whamageddon");
        const key = `whamageddon-${year}`;
        const body = el("div");
        box.append(body);

        const render = () => {
          const lostOn = store.get(key);
          body.replaceChildren();
          if (lostOn) {
            body.append(
              el("p", "kal-big", "🪦"),
              el("p", "kal-note", `Du røk ut ${lostOn}. desember. Hvil i fred.`),
              button("Angre (det var en coverversjon)", () => {
                store.set(key, "");
                render();
              }, "kal-b is-quiet")
            );
          } else {
            body.append(
              el("p", "kal-big", `Dag ${shownDay()}`),
              el("p", "kal-note", "Du lever fortsatt. Hold deg unna radioen."),
              button("😵 Jeg tapte", () => {
                store.set(key, String(shownDay()));
                news("whamageddon", `Whamageddon: Bruker røk ut ${shownDay()}. desember`);
                render();
              })
            );
          }
        };
        render();
      },
    },

    16: {
      title: "Julestressmåleren",
      dated: true,
      start(s) {
        const box = card(s, 16, "Farevarsel: julestress");
        const percent = clamp(Math.round(100 - (24 - shownDay()) * 3.5), 0, 100);
        const [level, color] =
          percent >= 90 ? ["Rødt nivå", "#ef4444"] : percent >= 75 ? ["Oransje nivå", "#f97316"] : ["Gult nivå", "#facc15"];

        const meter = el("div", "kal-meter");
        const fill = el("span");
        fill.style.width = `${percent}%`;
        fill.style.background = color;
        meter.append(fill);

        const worries = [
          "Har du kjøpt alle gavene? Nei.",
          "Juletreet står fortsatt i skogen.",
          "Du lovte å bake sju slag. Du har bakt null.",
          "Noen har invitert seg selv til julaften.",
          "Ribben er utsolgt i nærbutikken.",
        ];
        const note = el("p", "kal-note", worries[0]);
        let next = 1;
        s.interval(() => (note.textContent = worries[next++ % worries.length]), 5000);

        box.append(el("p", "kal-level", `⚠️ ${level}: ${percent} %`), meter, note);
      },
    },

    17: {
      title: "NisseGPT",
      start(s) {
        const chat = html(`
          <div class="kal-chat">
            <div class="kal-chat-panel" hidden>
              <header><b>🎅 NisseGPT</b><button type="button" data-a="close" aria-label="Lukk">×</button></header>
              <div class="kal-chat-log" aria-live="polite"></div>
              <form>
                <input type="text" placeholder="Spør om hva som helst" aria-label="Melding" maxlength="200" />
                <button type="submit" class="kal-b">Send</button>
              </form>
            </div>
            <button type="button" class="kal-chat-open">🎅 NisseGPT<span>Hei! Spør meg om hva som helst.</span></button>
          </div>`);
        const panel = chat.querySelector(".kal-chat-panel");
        const log = chat.querySelector(".kal-chat-log");
        const input = chat.querySelector("input");
        const opener = chat.querySelector(".kal-chat-open");

        const rules = [
          [/hvem er du|hva er du/i, "Jeg er en stor språkmodell trent på 4 milliarder ønskelister. Jeg tar aldri feil."],
          [/gave|ønsk|pakke/i, "Basert på dataene mine ønsker du deg sokker. Jeg er 100 % sikker. Det blir sokker."],
          [/snill|slem/i, "Jeg har sjekket listen to ganger. Resultatet er dessverre taushetsbelagt."],
          [/når|lenge|dager|jul/i, "Det er nøyaktig 3 dager til jul. Kilde: stol på meg."],
          [/hei|hallo|heisann/i, "Ho ho ho! For et fantastisk spørsmål."],
        ];
        const fallbacks = [
          "Som en stor språkmodell fra Nordpolen kan jeg ikke svare på det. Men har du vært snill?",
          "Flott spørsmål! Svaret er pepperkaker.",
          "Beklager, jeg hallusinerte akkurat et reinsdyr. Kan du gjenta?",
          "Det skal jeg videreformidle til Rudolf.",
          "Jeg har dessverre brukt opp alle tokenene mine på gløgg.",
          "Ifølge mine beregninger er svaret 42 marsipangriser.",
          "Det har jeg ikke lov til å si før julaften.",
        ];
        const answer = (question) => rules.find(([pattern]) => pattern.test(question))?.[1] ?? pick(fallbacks);

        const say = (who, text) => {
          const message = el("p", who, text);
          log.append(message);
          log.scrollTop = log.scrollHeight;
          return message;
        };

        opener.addEventListener("click", () => {
          panel.hidden = false;
          opener.hidden = true;
          if (!log.children.length) say("bot", "Ho ho ho! Jeg er NisseGPT. Hva lurer du på?");
          input.focus();
        });
        chat.querySelector('[data-a="close"]').addEventListener("click", () => {
          panel.hidden = true;
          opener.hidden = false;
        });
        chat.querySelector("form").addEventListener("submit", (event) => {
          event.preventDefault();
          const question = input.value.trim();
          if (!question) return;
          input.value = "";
          say("me", question);
          news("nissegpt", "NisseGPT svarte feil igjen – var 100 % sikker");
          const reply = say("bot", "…");
          s.timeout(() => {
            reply.textContent = answer(question);
            log.scrollTop = log.scrollHeight;
          }, rand(700, 1500));
        });

        s.add(chat);
        s.timeout(() => chat.classList.add("is-greeting"), 2500);
        s.timeout(() => chat.classList.remove("is-greeting"), 10000);
      },
    },

    18: {
      title: "Mandelen i grøten",
      start(s) {
        const box = card(s, 18, "Mandelen i grøten");
        const note = el("p", "kal-note", "Én av skålene skjuler mandelen. Du får ett forsøk.");
        const row = el("div", "kal-bowls");
        const winner = Math.floor(rand(0, 5));
        let done = false;

        for (let i = 0; i < 5; i++) {
          const bowl = button("🥣", () => {
            if (done) return;
            done = true;
            row.classList.add("is-done");
            row.children[winner].textContent = "🌰";
            if (i === winner) {
              note.textContent = "Du fant mandelen! Premien er en marsipangris. Du må fange den selv.";
              news("mandel", "Mandelen er funnet – vinneren krever marsipangris");
              const at = bowl.getBoundingClientRect();
              burst(at.left + at.width / 2, at.top, ["🐖", "🌰", "✨"], 10);
            } else {
              bowl.textContent = "😐";
              news("mandel", "Fant ikke mandelen – skylder på grøten");
              note.textContent = "Bare grøt. Prøv igjen i morgen (eller last siden på nytt, vi sier det ikke til noen).";
            }
          }, "kal-bowl");
          bowl.setAttribute("aria-label", `Skål ${i + 1}`);
          row.append(bowl);
        }
        box.append(row, note);
      },
    },

    19: {
      title: "Marsipangrisen stikker av",
      start(s) {
        const pig = el("div", "kal-gris");
        const body = el("span", "kal-gris-body", "🐖");
        pig.append(body, el("span", "kal-gris-oink", "nøff!"));
        s.add(pig);

        const edge = 50;
        let x = window.innerWidth * 0.3;
        let y = window.innerHeight * 0.72;
        let oinkTimer;

        const place = () => {
          x = clamp(x, edge, window.innerWidth - edge);
          y = clamp(y, edge + 30, window.innerHeight - edge - 30);
          pig.style.transform = `translate(${x}px, ${y}px)`;
        };

        const flee = (event) => {
          const dx = x - event.clientX;
          const dy = y - event.clientY;
          const distance = Math.hypot(dx, dy);
          if (distance > 130) return;

          const angle = distance < 1 ? rand(0, Math.PI * 2) : Math.atan2(dy, dx);
          let nextX = x + Math.cos(angle) * 190;
          let nextY = y + Math.sin(angle) * 190;

          // Cornered: bolt to somewhere else entirely
          const cornered =
            nextX < edge ||
            nextX > window.innerWidth - edge ||
            nextY < edge + 30 ||
            nextY > window.innerHeight - edge - 30;
          if (cornered) {
            nextX = rand(edge * 2, window.innerWidth - edge * 2);
            nextY = rand(edge * 2, window.innerHeight - edge * 2);
          }

          // The emoji faces left, so flip it when running right
          body.style.transform = nextX > x ? "scaleX(-1)" : "";
          x = nextX;
          y = nextY;
          place();
          news("gris", "Marsipangris på rømmen – publikum bes holde avstand");

          pig.classList.add("is-oinking");
          clearTimeout(oinkTimer);
          oinkTimer = s.timeout(() => pig.classList.remove("is-oinking"), 700);
        };

        place();
        s.on(window, "pointermove", flee);
        s.on(window, "pointerdown", flee);
        s.on(window, "resize", place);
      },
    },

    20: {
      title: "Bevis at du ikke er en grinch",
      start(s) {
        const rounds = [
          ["Velg alle rutene med ribbe", "Feil. Det der var pinnekjøtt."],
          ["Velg alle rutene med julestemning", "Nesten. Du nøler som en robot."],
          ["Velg alle rutene du ønsker deg til jul", "Godkjent. Du er neppe en grinch. ✅"],
        ];
        const box = html(`
          <div class="kal-sheet kal-captcha" role="dialog" aria-label="Grinch-test">
            <header><b>Bevis at du ikke er en grinch</b><span></span></header>
            <div class="kal-captcha-grid"></div>
            <footer><em></em><button type="button" class="kal-b">Bekreft</button></footer>
          </div>`);
        const grid = box.querySelector(".kal-captcha-grid");
        const task = box.querySelector("header span");
        const verdict = box.querySelector("em");
        let round = 0;

        for (const tile of ["🍖", "🥓", "🍪", "🐖", "🥩", "🎄", "🥔", "🍕", "🧦"]) {
          grid.append(button(tile, (event) => event.currentTarget.classList.toggle("is-picked"), ""));
        }
        const ask = () => {
          task.textContent = rounds[round][0];
          verdict.textContent = "";
          grid.querySelectorAll(".is-picked").forEach((tile) => tile.classList.remove("is-picked"));
        };

        box.querySelector("footer button").addEventListener("click", () => {
          if (round >= rounds.length) return;
          verdict.textContent = rounds[round][1];
          round++;
          if (round < rounds.length) s.timeout(ask, 1500);
          else {
            news("grinch", "Bekreftet: Bruker er ikke en grinch");
            s.timeout(() => closePopup(box), 1800);
          }
        });

        ask();
        s.add(box);
        s.cleanup(() => closePopup(box));
        s.timeout(() => openPopup(box, 20), 3500);
      },
    },

    21: {
      title: "Bare noen få dager igjen på lager!",
      start(s) {
        const box = html(`
          <div class="kal-press">
            <p class="kal-press-head"><i></i>Høy etterspørsel!</p>
            <p class="kal-press-main"></p>
            <p class="kal-press-deal"><s>Før: 365 dager</s><b></b><em></em></p>
            <p class="kal-press-sub"></p>
            <button type="button" class="kal-b">Reserver julaften nå</button>
          </div>`);
        document.querySelector(".clock").after(box);
        s.cleanup(() => box.remove());

        const pitches = [
          () => `👀 ${Math.floor(rand(3, 14))} andre ser på denne nedtellingen akkurat nå`,
          () => "⏰ Sist reservert for 2 minutter siden",
          () => "📈 Julaften er 97 % utsolgt i ditt område",
          () => "✅ Gratis avbestilling av jul fram til 23. desember",
        ];
        let next = 0;
        const update = () => {
          const days = daysLeft();
          box.querySelector(".kal-press-main").textContent = `Bare ${days} ${days === 1 ? "dag" : "dager"} igjen på lager!`;
          box.querySelector(".kal-press-deal b").textContent = `Nå: ${days} ${days === 1 ? "dag" : "dager"}`;
          box.querySelector(".kal-press-deal em").textContent = `−${Math.round((1 - days / 365) * 100)} %`;
          box.querySelector(".kal-press-sub").textContent = pitches[next++ % pitches.length]();
        };
        update();
        s.interval(update, 3500);

        const reserve = box.querySelector("button");
        reserve.addEventListener("click", () => {
          reserve.disabled = true;
          reserve.textContent = `Du er nr. ${Math.floor(rand(4_100_000, 4_900_000)).toLocaleString("nb-NO")} i køen`;
          news("kø", "Kø-kaos: Millioner prøver å reservere julaften samtidig");
        });
      },
    },

    22: {
      title: "Jul Premium",
      start(s) {
        // Only the seconds go behind the paywall. Days, hours and minutes stay free.
        // Clicking the lock always brings the offer up, whatever else is showing
        const lock = button("🔒 Premium", () => openPopup(offer, 99), "kal-lock");
        const offer = html(`
          <div class="kal-sheet kal-offer" role="dialog" aria-label="Jul Premium">
            <p><b>Du har brukt opp dine gratis sekunder denne måneden.</b><span>Oppgrader til Jul Premium for ubegrenset tilgang til sekunder.</span></p>
            <div class="kal-buttons">
              <button type="button" class="kal-b" data-a="buy">Oppgrader – 499 pepperkaker/mnd</button>
              <button type="button" class="kal-b is-quiet" data-a="ads">Fortsett med reklame</button>
            </div>
          </div>`);
        const text = offer.querySelector("span");
        const refusals = [
          ["Betalingen ble avvist. Nissen godtar ikke pepperkaker som valuta.", "Prøv igjen med marsipan"],
          ["Avvist igjen. Marsipan er heller ikke gyldig valuta.", "Prøv igjen med gløgg"],
          ["Kortet ditt er nå sperret på hele Nordpolen.", "Prøv igjen likevel"],
        ];
        let attempts = 0;

        const unlock = () => {
          root.classList.remove("kal-locked");
          closePopup(offer);
          lock.remove();
        };

        offer.addEventListener("click", (event) => {
          const action = event.target.dataset.a;
          if (action === "buy") {
            const buy = event.target;
            const [verdict, retry] = refusals[Math.min(attempts++, refusals.length - 1)];
            buy.disabled = true;
            text.textContent = "Behandler betaling …";
            s.timeout(() => {
              text.textContent = verdict;
              buy.textContent = retry;
              buy.disabled = false;
              news("premium", "Nordpolen avviser pepperkaker som betalingsmiddel");
            }, 1400);
          }
          if (action === "ads") {
            offer.querySelector(".kal-buttons").remove();
            text.textContent = "Reklame: Kjøp ribbe. Sekundene er tilbake om et øyeblikk …";
            s.timeout(unlock, 3000);
          }
        });

        root.classList.add("kal-locked");
        s.add(lock, document.querySelector('[data-unit="seconds"]').parentElement);
        s.add(offer);
        s.timeout(() => openPopup(offer, 22), 2500);
        s.cleanup(() => {
          root.classList.remove("kal-locked");
          closePopup(offer);
        });
      },
    },

    23: {
      title: "Disconissen",
      // The colours and the beat are CSS (html.dag-23)
      start(s) {
        s.add(el("div", "kal-beams"));
        s.add(el("div", "kal-discoball", "🪩"));
        const dancers = s.add(el("div", "kal-dancers"));
        dancers.append(el("span", "", "🕺"), el("span", "", "🎅"), el("span", "", "💃"));
      },
    },

    24: {
      title: "God jul!",
      start(s) {
        // The countdown has already moved on to next year, so say what day it is
        const banner = el("p", "kal-godjul", "GOD JUL!");
        main.prepend(banner);
        s.cleanup(() => banner.remove());

        const cheer = document.querySelector(".cheer");
        const before = cheer.textContent;
        cheer.textContent = "… og nå er det bare så lenge til neste gang!";
        s.cleanup(() => (cheer.textContent = before));

        // Confetti: a steady drizzle, plus a cannon every couple of seconds
        const canvas = s.add(el("canvas", "kal-canvas kal-confetti"));
        const ctx = canvas.getContext("2d");
        const colors = ["#ffd34d", "#7dffb0", "#7fd4ff", "#ffffff", "#ff8fb1", "#c4a1ff"];
        let width, height, frameId;
        let pieces = [];
        let last = performance.now();

        const piece = (x, y, speedX, speedY) => ({
          x, y, speedX, speedY,
          size: rand(5, 10),
          spin: rand(0, Math.PI * 2),
          spinSpeed: rand(-8, 8),
          color: pick(colors),
        });
        const resize = () => {
          const ratio = Math.min(window.devicePixelRatio || 1, 2);
          width = window.innerWidth;
          height = window.innerHeight;
          canvas.width = width * ratio;
          canvas.height = height * ratio;
          ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
        };
        const cannon = () => {
          const x = rand(width * 0.15, width * 0.85);
          const y = rand(height * 0.2, height * 0.6);
          for (let i = 0; i < 70; i++) {
            const angle = rand(0, Math.PI * 2);
            const power = rand(80, 420);
            pieces.push(piece(x, y, Math.cos(angle) * power, Math.sin(angle) * power - 150));
          }
          burst(x, y, ["🎁", "⭐", "🎄", "🔔", "✨"], 8);
        };
        const frame = (time) => {
          const seconds = Math.min(0.05, (time - last) / 1000);
          last = time;
          if (pieces.length < 400 && Math.random() < 0.6) pieces.push(piece(rand(0, width), -10, rand(-30, 30), rand(60, 140)));
          ctx.clearRect(0, 0, width, height);
          pieces = pieces.filter((p) => p.y < height + 20);
          for (const p of pieces) {
            p.speedY += 260 * seconds; // gravity
            p.speedX *= 0.99;
            p.x += p.speedX * seconds;
            p.y += Math.min(p.speedY, 220) * seconds;
            p.spin += p.spinSpeed * seconds;
            ctx.save();
            ctx.translate(p.x, p.y);
            ctx.rotate(p.spin);
            ctx.fillStyle = p.color;
            ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
            ctx.restore();
          }
          frameId = requestAnimationFrame(frame);
        };

        resize();
        s.on(window, "resize", resize);
        frameId = requestAnimationFrame(frame);
        s.cleanup(() => cancelAnimationFrame(frameId));
        s.timeout(cannon, 400);
        s.interval(cannon, 2400);
      },
    },
  };

  const dayNumbers = Object.keys(DAYS).map(Number);
  const upTo = (day) => new Set(dayNumbers.filter((n) => n <= day));

  /* ---------- Which days are on ---------- */

  // The calendar runs from 1 to 24 December. 0 means it is not calendar season.
  const realDay = () => {
    const now = new Date();
    return now.getMonth() === 11 && now.getDate() <= 24 ? now.getDate() : 0;
  };
  const forcedDay = clamp(Math.floor(Number(params.get("dag")) || 0), 0, 24);
  const today = () => forcedDay || realDay();

  // Zen mode switches everything off. People who have asked their device for
  // less motion start out calm.
  const savedCalm = store.get("ro-ned");
  let calm =
    savedCalm === null
      ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
      : savedCalm === "1";

  // Set by the test panel (or ?kun=) to override the date. null = follow the date.
  const soloDay = dayNumbers.includes(Number(params.get("kun"))) ? Number(params.get("kun")) : 0;
  let manual = soloDay ? new Set([soloDay]) : null;
  let solo = Boolean(soloDay);
  let cursor = soloDay || today() || 1;

  // The day the page is acting as: some days behave differently as the month goes on
  function shownDay() {
    return manual ? cursor : today();
  }
  function calendarNow() {
    return manual || forcedDay ? new Date(year, 11, shownDay(), 12) : new Date();
  }

  const running = new Map(); // day -> its scope
  let lastShown = shownDay();

  const wanted = () => manual ?? (calm ? new Set() : upTo(today()));

  function apply() {
    const days = wanted();
    const shown = shownDay();

    for (const [day, s] of running) {
      // Days that depend on the date start over when the date changes
      if (days.has(day) && !(DAYS[day].dated && shown !== lastShown)) continue;
      s.stop();
      running.delete(day);
      root.classList.remove(`dag-${day}`);
    }
    lastShown = shown;

    for (const day of [...days].sort((a, b) => a - b)) {
      if (running.has(day)) continue;
      const s = scope();
      root.classList.add(`dag-${day}`);
      running.set(day, s);
      DAYS[day].start(s);
    }

    renderControls();
    renderPanel();
  }

  // A page left open overnight (on a TV, say) opens the next door by itself
  let lastToday = today();
  setInterval(() => {
    if (today() === lastToday) return;
    lastToday = today();
    if (!manual) cursor = lastToday || 1;
    apply();
  }, 30000);

  /* ---------- Today's door and the zen mode button ---------- */

  const controls = el("div", "kal-ui");
  const door = el("span", "kal-luke");
  const calmButton = button("", () => {
    calm = running.size > 0;
    manual = null;
    store.set("ro-ned", calm ? "1" : "0");
    apply();
  }, "kal-calm");
  controls.append(door, calmButton);

  // On narrow screens the cards sit below the countdown, so point the way
  const more = button("Flere luker ↓", () => dock.scrollIntoView({ behavior: "smooth" }), "kal-more");
  window.addEventListener("scroll", () => more.classList.toggle("is-gone", window.scrollY > 40), { passive: true });
  document.body.append(controls, more);

  function renderControls() {
    const newest = Math.max(0, ...running.keys());
    controls.hidden = !manual && today() === 0;
    door.hidden = newest === 0;
    door.replaceChildren();
    if (newest) door.append(el("b", "", `Luke ${newest}`), el("span", "", `: ${DAYS[newest].title}`));
    calmButton.textContent = running.size > 0 ? "Zen-modus" : "Julemodus";
    more.hidden = !dock.querySelector(".kal-card");
  }

  /* ---------- Test panel ---------- */

  const testing =
    location.protocol === "file:" ||
    ["localhost", "127.0.0.1"].includes(location.hostname) ||
    params.has("test");

  let panel;

  function showCursor() {
    manual = solo ? new Set([cursor]) : upTo(cursor);
    apply();
  }

  function step(direction) {
    cursor = ((cursor - 1 + direction + 24) % 24) + 1;
    showCursor();
  }

  function buildPanel() {
    panel = html(`
      <div class="kal-debug">
        <header title="Drag to move"><b>Julekalender test</b><button type="button" data-act="fold" title="Hide/show">–</button></header>
        <div class="kal-debug-body">
          <div class="kal-debug-step">
            <button type="button" data-act="prev" title="Previous day (←)">‹</button>
            <span class="kal-debug-day"></span>
            <button type="button" data-act="next" title="Next day (→)">›</button>
          </div>
          <label><input type="checkbox" data-act="solo"> Only this day (no stacking)</label>
          <div class="kal-debug-grid"></div>
          <div class="kal-debug-row">
            <button type="button" data-act="real">Real date</button>
            <button type="button" data-act="none">All off</button>
            <button type="button" data-act="all">All on</button>
          </div>
          <p class="kal-debug-mode"></p>
          <p>‹ › or the arrow keys step through the days. Click a number to switch just that day on or off. Drag the title to move this panel.</p>
        </div>
      </div>`);

    const grid = panel.querySelector(".kal-debug-grid");
    for (const day of dayNumbers) {
      const number = el("button", "", String(day));
      number.type = "button";
      number.dataset.day = day;
      number.title = DAYS[day].title;
      grid.append(number);
    }

    panel.addEventListener("click", (event) => {
      const target = event.target.closest("button");
      if (!target) return;

      if (target.dataset.day) {
        // Free-form: flip just this one day
        const day = Number(target.dataset.day);
        manual = new Set(running.keys());
        manual.has(day) ? manual.delete(day) : manual.add(day);
        cursor = day;
        return apply();
      }

      const act = target.dataset.act;
      if (act === "fold") panel.classList.toggle("is-folded");
      if (act === "prev") step(-1);
      if (act === "next") step(1);
      if (act === "real") {
        manual = null;
        cursor = today() || 1;
        apply();
      }
      if (act === "none") {
        manual = new Set();
        apply();
      }
      if (act === "all") {
        manual = new Set(dayNumbers);
        cursor = 24;
        apply();
      }
    });

    panel.querySelector('[data-act="solo"]').addEventListener("change", (event) => {
      solo = event.target.checked;
      showCursor();
    });

    window.addEventListener("keydown", (event) => {
      if (event.target.closest("input, textarea")) return;
      if (event.key === "ArrowLeft") step(-1);
      if (event.key === "ArrowRight") step(1);
    });

    // Drag by the title bar, since something is always in the way
    const bar = panel.querySelector("header");
    bar.addEventListener("pointerdown", (down) => {
      if (down.target.closest("button")) return;
      const box = panel.getBoundingClientRect();
      const offsetX = down.clientX - box.left;
      const offsetY = down.clientY - box.top;
      const move = (event) => {
        panel.style.left = `${clamp(event.clientX - offsetX, 0, window.innerWidth - 60)}px`;
        panel.style.top = `${clamp(event.clientY - offsetY, 0, window.innerHeight - 30)}px`;
        panel.style.bottom = "auto";
      };
      const up = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
      down.preventDefault();
    });

    document.body.append(panel);
  }

  function renderPanel() {
    if (!panel) return;

    panel.querySelector(".kal-debug-day").textContent = `Day ${cursor}: ${DAYS[cursor].title}`;
    panel.querySelector('[data-act="solo"]').checked = solo;
    for (const number of panel.querySelectorAll("[data-day]")) {
      number.classList.toggle("is-on", running.has(Number(number.dataset.day)));
      number.classList.toggle("is-cursor", Number(number.dataset.day) === cursor);
    }

    const day = today();
    panel.querySelector(".kal-debug-mode").textContent = manual
      ? `Showing ${running.size} of 24 days, acting as ${cursor} December.`
      : calm
        ? "Following the date, but zen mode is on, so nothing shows."
        : day
          ? `Following the date: ${day} December${forcedDay ? " (pretended with ?dag)" : ""}.`
          : "Following the date: outside 1–24 December, so nothing shows.";
  }

  /* ---------- Styles ---------- */

  // The knitted pattern for day 9: one tile as tall as the digits
  const sweater = encodeURIComponent(`
    <svg xmlns="http://www.w3.org/2000/svg" width="32" height="64" viewBox="0 0 32 64">
      <rect width="32" height="64" fill="#fff8e7"/>
      <rect width="32" height="17" fill="#1d3a6b"/>
      <rect y="47" width="32" height="17" fill="#0b6b3a"/>
      <g fill="#fff"><circle cx="8" cy="12.5" r="1.8"/><circle cx="24" cy="12.5" r="1.8"/><circle cx="8" cy="51.5" r="1.8"/><circle cx="24" cy="51.5" r="1.8"/></g>
      <g fill="none" stroke="#d11a4a" stroke-width="2.6">
        <path d="M-4 23l4-4 8 4 8-4 8 4 8-4 4 4"/><path d="M-4 41l4 4 8-4 8 4 8-4 8 4 4-4"/>
      </g>
      <g stroke="#0b6b3a" stroke-width="2.4" stroke-linecap="round"><path d="M16 26v12M10 32h12M12 28l8 8M20 28l-8 8"/></g>
      <g fill="#d11a4a"><circle cx="0" cy="32" r="2"/><circle cx="32" cy="32" r="2"/></g>
    </svg>`.replace(/\s+/g, " "));

  const style = el("style");
  style.textContent = `
    body { background: #490418; }
    .kal-layer { position: fixed; inset: 0; z-index: 10; overflow: hidden; pointer-events: none; }
    .kal-layer button, .kal-layer input, .kal-sheet, .kal-chat-panel { pointer-events: auto; }
    .kal-canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
    .kal-confetti { z-index: 8; }
    .kal-bit { position: absolute; z-index: 9; font-size: 1.5rem; line-height: 1; }

    /* Shared bits: buttons, pop-up sheets */
    .kal-b { padding: 0.35rem 0.8rem; border: 0; border-radius: 999px; background: white; color: #490418; font: inherit; font-size: 0.85rem; font-weight: bold; cursor: pointer; }
    .kal-b.is-quiet { background: transparent; color: inherit; box-shadow: inset 0 0 0 1.5px currentColor; }
    .kal-b:disabled { opacity: 0.6; cursor: default; }
    .kal-buttons { display: flex; flex-wrap: wrap; gap: 0.4rem; }
    .kal-sheet { position: absolute; z-index: 5; left: 50%; bottom: calc(var(--kal-bottom, 0px) + 0.75rem); width: min(34rem, calc(100% - 1.5rem)); padding: 0.9rem 1rem; border-radius: 0.75rem; background: white; color: #2a0a12; box-shadow: 0 10px 40px rgba(0, 0, 0, 0.45); transform: translate(-50%, 160%); transition: transform 0.45s cubic-bezier(0.2, 1.2, 0.4, 1); }
    .kal-sheet.is-open { transform: translate(-50%, 0); }
    .kal-sheet .kal-b { background: #db0b46; color: white; }
    .kal-sheet .kal-b.is-quiet { background: transparent; color: #490418; }

    /* 2: fairy lights */
    .kal-lys { position: absolute; top: 0; left: 0; right: 0; display: flex; justify-content: center; }
    .kal-lys span { flex: 0 0 56px; height: 18px; position: relative; border-bottom: 2px solid rgba(0, 0, 0, 0.5); border-radius: 0 0 50% 50% / 0 0 100% 100%; }
    .kal-lys span::after { content: ""; position: absolute; left: 50%; top: 100%; width: 10px; height: 14px; margin-left: -5px; border-radius: 50% 50% 50% 50% / 40% 40% 60% 60%; background: var(--color); box-shadow: 0 0 12px 3px var(--color); animation: kal-blink 2.4s ease-in-out infinite; animation-delay: var(--delay); }
    .kal-lys span:nth-child(4n + 1) { --color: #ffd34d; --delay: 0s; }
    .kal-lys span:nth-child(4n + 2) { --color: #7dffb0; --delay: -0.6s; }
    .kal-lys span:nth-child(4n + 3) { --color: #7fd4ff; --delay: -1.2s; }
    .kal-lys span:nth-child(4n) { --color: #fff3d6; --delay: -1.8s; }
    @keyframes kal-blink { 50% { opacity: 0.35; } }

    /* 3: the nisse, from any edge */
    .kal-nisse { position: absolute; z-index: 1; padding: 0; border: 0; background: none; line-height: 0; cursor: pointer; transition: transform 0.5s cubic-bezier(0.3, 1.4, 0.5, 1); }
    .kal-nisse.is-over { position: fixed; z-index: 16; }
    .kal-nisse svg { display: block; }
    .kal-nisse-eyes { animation: kal-shifty 2.6s steps(1) infinite; }
    .kal-nisse-pen { transform-box: fill-box; transform-origin: 20% 90%; animation: kal-scribble 0.28s ease-in-out infinite alternate; }
    @keyframes kal-shifty { 0%, 100% { transform: translateX(-2.5px); } 45% { transform: translateX(2.5px); } 80% { transform: none; } }
    @keyframes kal-scribble { from { transform: rotate(-7deg); } to { transform: rotate(7deg); } }
    .kal-nisse[data-edge="bottom"] { left: var(--at); bottom: var(--kal-bottom, 0px); transform: translateY(110%) rotate(-8deg); }
    .kal-nisse[data-edge="bottom"].is-up { transform: translateY(14%) rotate(6deg); }
    .kal-nisse[data-edge="top"] { left: var(--at); top: 0; transform: translateY(-110%) rotate(188deg); }
    .kal-nisse[data-edge="top"].is-up { transform: translateY(-14%) rotate(174deg); }
    .kal-nisse[data-edge="left"] { top: var(--at); left: 0; transform: translateX(-115%) rotate(98deg); }
    .kal-nisse[data-edge="left"].is-up { transform: translateX(-14%) rotate(84deg); }
    .kal-nisse[data-edge="right"] { top: var(--at); right: 0; transform: translateX(115%) rotate(-98deg); }
    .kal-nisse[data-edge="right"].is-up { transform: translateX(14%) rotate(-84deg); }
    .kal-notat { position: fixed; z-index: 17; pointer-events: none; width: min(14rem, 44vw); padding: 0.55rem 0.8rem 0.7rem 1.5rem; border-radius: 3px; background: repeating-linear-gradient(#fff7d6 0 1.45rem, #e4d6a0 1.45rem calc(1.45rem + 1px)); box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45); color: #2a0a12; font: 1.05rem/1.45rem "Bradley Hand", "Segoe Print", "Noteworthy", cursive; opacity: 0; transform: translate(-50%, -50%) rotate(-3deg) scale(0.5); transition: opacity 0.25s, transform 0.3s cubic-bezier(0.3, 1.4, 0.5, 1); }
    .kal-notat::before { content: ""; position: absolute; left: 1rem; top: 0; bottom: 0; border-left: 1px solid #ef9a9a; }
    .kal-notat.is-shown { opacity: 1; transform: translate(-50%, -50%) rotate(-3deg) scale(1); }
    .kal-notat strong { display: block; font: bold 0.68rem/1.45rem Arial, Helvetica, sans-serif; letter-spacing: 0.08em; text-transform: uppercase; color: #8a6d1a; }
    .kal-notat span:not(:empty) { display: inline-block; margin-top: 0.3rem; padding: 0 0.6rem; border: 3px solid #c8102e; border-radius: 4px; color: #c8102e; font: bold 1.5rem/1.9rem Arial, Helvetica, sans-serif; letter-spacing: 0.1em; text-transform: uppercase; transform: rotate(-6deg); }

    /* 4: advent candles */
    .kal-advent { position: absolute; z-index: 3; top: 2.4rem; left: 0.9rem; display: flex; align-items: flex-end; gap: 9px; padding: 0 8px 4px; border-bottom: 4px solid #ffd34d; border-radius: 0 0 6px 6px; pointer-events: auto; }
    .kal-advent span { position: relative; width: 12px; border-radius: 3px 3px 0 0; background: linear-gradient(90deg, #a98bd6, #7c5ab0); }
    .kal-advent span::after { content: ""; position: absolute; left: 50%; bottom: 100%; width: 2px; height: 5px; margin-left: -1px; background: #2a0a12; }
    .kal-advent span.is-lit::before { content: ""; position: absolute; left: 50%; bottom: calc(100% + 3px); width: 9px; height: 15px; margin-left: -4.5px; border-radius: 50% 50% 50% 50% / 70% 70% 30% 30%; background: radial-gradient(circle at 50% 75%, #fff7c2, #ffb52e 60%, #ff6a00); box-shadow: 0 0 14px 4px rgba(255, 190, 70, 0.7); transform-origin: 50% 100%; animation: kal-flame 0.9s ease-in-out infinite alternate; }
    .kal-advent span:nth-child(2)::before { animation-delay: -0.3s; }
    .kal-advent span:nth-child(3)::before { animation-delay: -0.6s; }
    @keyframes kal-flame { from { transform: scale(1, 1) rotate(-3deg); } to { transform: scale(0.88, 1.12) rotate(4deg); } }

    /* 5: the gingerbread man */
    .kal-pepperkake { position: absolute; z-index: 1; left: 0; bottom: var(--kal-bottom, 0px); padding: 0; border: 0; background: none; cursor: pointer; }
    .kal-pepperkake svg { display: block; transform-origin: 50% 100%; animation: kal-waddle 0.5s ease-in-out infinite alternate; }
    @keyframes kal-waddle { from { transform: rotate(-7deg); } to { transform: rotate(7deg); } }

    /* 6: the cookie banner */
    .kal-cookie p { margin: 0 0 0.7rem; }
    .kal-cookie p span { display: block; }

    /* 7: the marzipan pig */
    .kal-gris { position: absolute; z-index: 1; left: 0; top: 0; font-size: 3rem; line-height: 1; transition: transform 0.35s ease-out; }
    .kal-gris-body { display: block; margin: -0.5em 0 0 -0.5em; transition: transform 0.1s; }
    .kal-gris-oink { position: absolute; left: 0.4em; top: -1.6em; font-size: 1rem; font-weight: bold; color: #ffd34d; opacity: 0; transition: opacity 0.2s; white-space: nowrap; }
    .kal-gris.is-oinking .kal-gris-oink { opacity: 1; }

    /* 8: julebrus. Brown is a whole colour scheme. */
    html.kal-brun body { background: #2b1206; }
    html.kal-brun main { background: radial-gradient(ellipse at bottom, #f6a821 0%, #b4560f 32%, #5c2408 68%, #2b1206 100%); }
    .kal-chart { display: block; width: 100%; height: 3.4rem; border-radius: 0.3rem; background: rgba(255, 255, 255, 0.07); }
    .kal-chart polyline { fill: none; stroke-width: 2; stroke-linejoin: round; vector-effect: non-scaling-stroke; }
    .kal-chart [data-team="rød"] { stroke: #ff6b8a; }
    .kal-chart [data-team="brun"] { stroke: #ffb627; }
    .kal-quotes { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0 0.5rem; margin: 0.3rem 0 0.5rem; font-size: 0.7rem !important; font-weight: bold; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .kal-quotes [data-team="rød"] { color: #ff8fa6; }
    .kal-quotes [data-team="brun"] { color: #ffc24d; }

    /* 10: the dinner vote */
    .kal-caption { margin-bottom: 0.35rem; opacity: 0.75; }
    .kal-vote { display: grid; gap: 0.25rem; }
    .kal-vote button { position: relative; display: flex; justify-content: space-between; padding: 0.22rem 0.55rem; border: 0; border-radius: 0.35rem; background: rgba(255, 255, 255, 0.12); color: white; font: inherit; font-size: 0.85rem; font-weight: bold; font-variant-numeric: tabular-nums; cursor: pointer; overflow: hidden; }
    .kal-vote button::before { content: ""; position: absolute; inset: 0 auto 0 0; width: var(--share); background: rgba(255, 255, 255, 0.26); transition: width 0.9s; }
    .kal-vote button span { position: relative; }
    .kal-vote.is-voted button { cursor: default; }
    .kal-vote button.is-mine { box-shadow: inset 0 0 0 2px #ef4444; }
    .kal-feed { margin: 0; padding: 0; list-style: none; font-size: 0.82rem; line-height: 1.3; }
    .kal-feed li { margin-top: 0.4rem; padding-left: 0.6rem; border-left: 2px solid #ffd34d; animation: kal-feed 0.4s ease-out; }
    .kal-feed li:last-child { font-weight: bold; }
    @keyframes kal-feed { from { opacity: 0; transform: translateX(-10px); } }

    /* 9: sweater on the digits */
    html.dag-9 .num { background: repeating-linear-gradient(90deg, rgba(0, 0, 0, 0.09) 0 1px, transparent 1px 4px), url("data:image/svg+xml,${sweater}") 0 0 / 2rem 4rem; -webkit-background-clip: text; background-clip: text; color: transparent; -webkit-text-fill-color: transparent; filter: drop-shadow(0 2px 0 rgba(0, 0, 0, 0.4)); }

    /* 11: notifications */
    .kal-notifs { position: absolute; z-index: 7; top: 6.4rem; left: 0.75rem; width: min(20rem, calc(100% - 1.5rem)); display: flex; flex-direction: column; gap: 0.4rem; }
    .kal-notif { display: flex; gap: 0.6rem; align-items: center; padding: 0.55rem 0.7rem; border: 0; border-radius: 0.9rem; background: rgba(250, 250, 250, 0.95); color: #1b1b1f; font: inherit; font-size: 0.85rem; line-height: 1.3; text-align: left; cursor: pointer; box-shadow: 0 8px 30px rgba(0, 0, 0, 0.35); animation: kal-notif 0.45s cubic-bezier(0.2, 1.2, 0.4, 1); }
    .kal-notif i { flex: none; font-size: 1.6rem; font-style: normal; }
    .kal-notif span { flex: 1; }
    .kal-notif small { float: right; color: #777; }
    .kal-notif em { font-style: normal; }
    @keyframes kal-notif { from { transform: translateX(-120%); } }

    /* 12: the butler and the tiger */
    .kal-rug { position: absolute; left: 50%; bottom: calc(var(--kal-bottom, 0px) - 0.4rem); margin-left: -1.4rem; font-size: 2.8rem; line-height: 1; transform: scaleY(0.45); }
    .kal-butler { position: absolute; z-index: 1; left: 0; bottom: var(--kal-bottom, 0px); font-size: 4rem; line-height: 1; transform: translateX(-90px); transform-origin: 50% 100%; }
    .kal-quote { position: absolute; left: 50%; bottom: calc(var(--kal-bottom, 0px) + 5rem); padding: 0.3rem 0.8rem; border-radius: 999px; background: white; color: #2a0a12; font-weight: bold; white-space: nowrap; opacity: 0; transform: translateX(-50%) translateY(10px); transition: opacity 0.3s, transform 0.3s; }
    .kal-quote.is-on { opacity: 1; transform: translateX(-50%); }

    /* 13: Lucia */
    html.dag-13 .unit, html.dag-22 .unit { position: relative; }
    .kal-crown { position: absolute; left: 50%; bottom: 100%; margin-bottom: -0.6rem; transform: translateX(-50%); font-size: 0.95rem; letter-spacing: 0.1em; white-space: nowrap; filter: drop-shadow(0 0 6px rgba(255, 200, 80, 0.9)); pointer-events: none; }
    .kal-dim { position: absolute; inset: 0; z-index: 2; background: radial-gradient(ellipse at 50% 55%, rgba(8, 2, 24, 0.12) 20%, rgba(8, 2, 24, 0.84) 78%); opacity: 0; transition: opacity 2s; }
    .kal-dim.is-on { opacity: 1; }
    .kal-lucia { position: absolute; z-index: 3; left: 0; bottom: calc(var(--kal-bottom, 0px) + 12%); display: flex; gap: 1.1rem; font-size: 2.6rem; line-height: 1; white-space: nowrap; transform: translateX(-100%); }
    .kal-lucia span { position: relative; padding-top: 1.1rem; animation: kal-bob 0.9s ease-in-out infinite alternate; }
    .kal-lucia span:nth-child(even) { animation-delay: -0.45s; }
    .kal-lucia i { position: absolute; left: 50%; top: 0; transform: translateX(-50%); font-size: 1.2rem; font-style: normal; white-space: nowrap; letter-spacing: -0.25em; filter: drop-shadow(0 0 10px rgba(255, 210, 100, 1)); }
    .kal-lucia b { position: absolute; left: 50%; bottom: calc(100% + 0.3rem); transform: translateX(-50%); padding: 0.25rem 0.65rem; border-radius: 0.8rem 0.8rem 0.8rem 0.2rem; background: white; color: #2a0a12; font-size: 0.85rem; line-height: 1.3; white-space: nowrap; animation: kal-say 2.8s ease-out forwards; }
    @keyframes kal-bob { to { transform: translateY(-5px); } }
    @keyframes kal-say { from { opacity: 0; transform: translateX(-50%) translateY(6px); } 10%, 85% { opacity: 1; transform: translateX(-50%); } to { opacity: 0; transform: translateX(-50%); } }

    /* 14: julebord */
    html.dag-14 .num { animation: kal-sway 3.2s ease-in-out infinite; }
    html.dag-14 .unit:nth-child(2) .num { animation-duration: 3.9s; animation-delay: -1.1s; }
    html.dag-14 .unit:nth-child(3) .num { animation-duration: 2.7s; animation-delay: -0.4s; }
    html.dag-14 .unit:nth-child(4) .num { animation-duration: 4.3s; animation-delay: -2s; }
    @keyframes kal-sway { 0%, 100% { transform: rotate(-5deg) translateX(-4px); } 50% { transform: rotate(6deg) translateX(5px); } }
    .kal-hikk { position: absolute; z-index: 4; font-weight: bold; font-style: italic; color: #ffd34d; animation: kal-hikk 1.4s ease-out forwards; }
    @keyframes kal-hikk { from { opacity: 0; transform: translateY(0) rotate(-8deg); } 20% { opacity: 1; } to { opacity: 0; transform: translateY(-40px) rotate(10deg); } }

    /* The dock and its cards (8, 10, 15, 16, 18) */
    .kal-dock { position: relative; z-index: 15; display: grid; grid-template-columns: repeat(auto-fill, minmax(15rem, 1fr)); align-items: start; gap: 0.6rem; padding: 1.25rem 0.75rem calc(var(--kal-bottom, 0px) + 5rem); color: white; }
    .kal-dock > div { display: contents; }
    .kal-dock:not(:has(.kal-card)) { display: none; }
    .kal-card { padding: 0.65rem 0.8rem 0.75rem; border-radius: 0.7rem; background: rgba(0, 0, 0, 0.32); backdrop-filter: blur(6px); }
    .kal-card h2 { margin: 0 0 0.45rem; font-size: 0.9rem; }
    .kal-card p { font-size: 0.85rem; line-height: 1.35; }
    .kal-note { margin-top: 0.45rem; }
    .kal-note:empty { display: none; }
    .kal-big { font-size: 1.6rem; font-weight: bold; line-height: 1.2; }
    .kal-level { font-weight: bold; }
    .kal-meter { height: 0.7rem; margin-top: 0.35rem; border-radius: 999px; background: rgba(255, 255, 255, 0.2); overflow: hidden; }
    .kal-meter span { display: block; height: 100%; border-radius: inherit; animation: kal-tremble 0.18s linear infinite alternate; }
    @keyframes kal-tremble { to { transform: translateX(3px); } }
    .kal-bowls { display: flex; gap: 0.15rem; }
    .kal-bowl { flex: 1; padding: 0.1rem 0; border: 0; border-radius: 0.4rem; background: none; font-size: 1.7rem; line-height: 1.2; cursor: pointer; transition: transform 0.15s; }
    .kal-bowl:hover { transform: translateY(-4px); }
    .kal-bowls.is-done .kal-bowl { cursor: default; transform: none; }
    @media (min-width: 1100px) {
      /* A column of cards on each side of the countdown */
      .kal-dock { position: fixed; top: 6.6rem; left: 0.75rem; right: 0.75rem; display: flex; justify-content: space-between; padding: 0; pointer-events: none; }
      .kal-dock > div { display: flex; flex-direction: column; gap: 0.6rem; width: 15rem; max-height: calc(100dvh - 11.5rem); overflow-y: auto; scrollbar-width: none; pointer-events: auto; }
      .kal-dock > div:empty { visibility: hidden; }
      .kal-more { display: none; }
      /* Notifications move down out of the cards' way */
      .kal-notifs { top: auto; bottom: calc(var(--kal-bottom, 0px) + 0.75rem); flex-direction: column-reverse; }
    }

    /* 17: NisseGPT */
    .kal-chat { position: absolute; z-index: 6; right: 0.75rem; bottom: calc(var(--kal-bottom, 0px) + 0.75rem); display: flex; flex-direction: column; align-items: flex-end; }
    .kal-chat-open { position: relative; padding: 0.55rem 0.9rem; border: 0; border-radius: 999px; background: #10a37f; color: white; font: inherit; font-weight: bold; cursor: pointer; box-shadow: 0 6px 24px rgba(0, 0, 0, 0.4); }
    .kal-chat-open[hidden] { display: none; }
    .kal-chat-open span { position: absolute; right: 0; bottom: calc(100% + 0.5rem); width: max-content; max-width: 14rem; padding: 0.45rem 0.7rem; border-radius: 0.8rem 0.8rem 0.2rem 0.8rem; background: white; color: #1b1b1f; font-size: 0.85rem; font-weight: normal; opacity: 0; transform: translateY(8px); transition: opacity 0.3s, transform 0.3s; pointer-events: none; }
    .kal-chat.is-greeting .kal-chat-open span { opacity: 1; transform: none; }
    .kal-chat-panel { display: flex; flex-direction: column; width: min(19rem, calc(100vw - 1.5rem)); height: 22rem; max-height: calc(100dvh - 8rem); border-radius: 0.9rem; background: white; color: #1b1b1f; overflow: hidden; box-shadow: 0 10px 40px rgba(0, 0, 0, 0.5); }
    .kal-chat-panel[hidden] { display: none; }
    .kal-chat-panel header { display: flex; justify-content: space-between; align-items: center; padding: 0.55rem 0.8rem; background: #10a37f; color: white; }
    .kal-chat-panel header button { border: 0; background: none; color: inherit; font-size: 1.3rem; line-height: 1; cursor: pointer; }
    .kal-chat-log { flex: 1; display: flex; flex-direction: column; gap: 0.4rem; padding: 0.7rem; overflow-y: auto; font-size: 0.9rem; line-height: 1.35; }
    .kal-chat-log p { max-width: 85%; padding: 0.4rem 0.65rem; border-radius: 0.8rem; }
    .kal-chat-log .bot { align-self: flex-start; background: #eef1f0; }
    .kal-chat-log .me { align-self: flex-end; background: #10a37f; color: white; }
    .kal-chat-panel form { display: flex; gap: 0.4rem; padding: 0.55rem; border-top: 1px solid #ddd; }
    .kal-chat-panel input { flex: 1; min-width: 0; padding: 0.4rem 0.7rem; border: 1px solid #ccc; border-radius: 999px; font: inherit; font-size: 0.9rem; }
    .kal-chat-panel .kal-b { background: #10a37f; color: white; }

    /* 19: news ticker */
    html.kal-has-ticker { --kal-bottom: 2.25rem; }
    .kal-ticker { position: absolute; left: 0; right: 0; bottom: 0; z-index: 4; height: 2.25rem; display: flex; align-items: center; background: #1c0309; color: white; font-weight: bold; white-space: nowrap; }
    .kal-ticker strong { flex: none; align-self: stretch; display: flex; align-items: center; padding: 0 0.75rem; background: #ffd34d; color: #490418; text-transform: uppercase; z-index: 1; }
    .kal-ticker-track { display: flex; }
    .kal-ticker-track > div { display: flex; }
    .kal-ticker-track span { padding: 0 1.25rem; }
    .kal-ticker-track span::after { content: "🎄"; margin-left: 2.5rem; }

    /* 20: the grinch test. A side card on wide screens, a bottom sheet on phones. */
    .kal-captcha { width: min(19rem, calc(100% - 1.5rem)); padding: 0; overflow: hidden; }
    .kal-captcha header { padding: 0.7rem 0.8rem; background: #1a73e8; color: white; font-size: 0.85rem; }
    .kal-captcha header span { display: block; font-size: 1.05rem; font-weight: bold; line-height: 1.25; }
    .kal-captcha-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 3px; padding: 3px; }
    .kal-captcha-grid button { aspect-ratio: 1.7; border: 0; background: #eef1f4; font-size: 1.7rem; cursor: pointer; }
    .kal-captcha-grid button.is-picked { outline: 4px solid #1a73e8; outline-offset: -4px; background: #d2e3fc; }
    .kal-captcha footer { display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; padding: 0.5rem 0.6rem; font-size: 0.85rem; }
    .kal-captcha footer em { font-style: normal; font-weight: bold; }
    .kal-captcha .kal-b { flex: none; border-radius: 0.3rem; background: #1a73e8; }
    @media (max-width: 767px) {
      .kal-luke span { display: none; }
    }

    /* 21: booking-site pressure */
    .kal-press { width: min(21rem, calc(100% - 1.5rem)); margin-bottom: 0.9rem; padding: 0.7rem 0.9rem 0.8rem; border-left: 6px solid #e11d48; border-radius: 0.5rem; background: white; color: #2a0a12; font-size: 0.9rem; line-height: 1.35; box-shadow: 0 10px 36px rgba(0, 0, 0, 0.45), 0 0 0 0 rgba(255, 211, 77, 0.9); animation: kal-urgent 5s ease-in-out infinite; }
    .kal-press-head { display: flex; align-items: center; gap: 0.4rem; color: #e11d48; font-size: 0.78rem; font-weight: bold; text-transform: uppercase; letter-spacing: 0.04em; }
    .kal-press-head i { width: 0.6rem; height: 0.6rem; border-radius: 50%; background: #e11d48; animation: kal-blink 0.9s ease-in-out infinite; }
    .kal-press-main { font-size: 1.25rem; font-weight: bold; line-height: 1.2; }
    .kal-press-deal { display: flex; align-items: center; gap: 0.5rem; margin: 0.2rem 0; }
    .kal-press-deal s { color: #8a7a7e; }
    .kal-press-deal em { padding: 0.05rem 0.4rem; border-radius: 0.3rem; background: #16a34a; color: white; font-style: normal; font-weight: bold; }
    .kal-press-sub { min-height: 1.35em; }
    .kal-press .kal-b { margin-top: 0.5rem; width: 100%; border-radius: 0.4rem; background: #e11d48; color: white; }
    .kal-press .kal-b:disabled { background: #8a7a7e; cursor: default; }
    @keyframes kal-urgent {
      0%, 86%, 100% { transform: none; box-shadow: 0 10px 36px rgba(0, 0, 0, 0.45), 0 0 0 0 rgba(255, 211, 77, 0); }
      88% { transform: translateX(-6px) rotate(-1.5deg); box-shadow: 0 10px 36px rgba(0, 0, 0, 0.45), 0 0 0 0 rgba(255, 211, 77, 0.9); }
      91% { transform: translateX(6px) rotate(1.5deg); }
      94% { transform: translateX(-4px) rotate(-1deg); }
      97% { transform: translateX(3px); box-shadow: 0 10px 36px rgba(0, 0, 0, 0.45), 0 0 0 14px rgba(255, 211, 77, 0); }
    }

    /* 22: Jul Premium. Only the seconds are locked. */
    html.kal-locked [data-unit="seconds"] { filter: blur(4px); }
    .kal-lock { position: absolute; z-index: 16; left: 50%; top: 1.2rem; transform: translateX(-50%) rotate(-6deg); padding: 0.25rem 0.6rem; border: 0; border-radius: 999px; background: #ffd34d; color: #490418; font: inherit; font-size: 0.8rem; font-weight: bold; white-space: nowrap; cursor: pointer; box-shadow: 0 4px 14px rgba(0, 0, 0, 0.4); }
    .kal-offer { width: min(26rem, calc(100% - 1.5rem)); background: linear-gradient(135deg, #fff, #fff3c4); }
    .kal-offer p { margin: 0 0 0.7rem; }
    .kal-offer p span { display: block; }

    /* 23: disco */
    html.dag-23 main { animation: kal-hue 9s linear infinite; }
    html.dag-23 .clock { animation: kal-beat 0.5s ease-in-out infinite alternate; }
    html.dag-23 .kal-lys span::after { animation-duration: 0.45s; }
    @keyframes kal-hue { to { filter: hue-rotate(360deg); } }
    @keyframes kal-beat { to { transform: scale(1.05); } }
    .kal-beams { position: absolute; inset: -60%; background: conic-gradient(from 0deg, transparent 0 8%, rgba(255, 0, 140, 0.33) 9% 12%, transparent 13% 24%, rgba(0, 255, 200, 0.28) 25% 28%, transparent 29% 49%, rgba(255, 230, 0, 0.28) 50% 53%, transparent 54% 74%, rgba(90, 130, 255, 0.36) 75% 78%, transparent 79%); mix-blend-mode: screen; animation: kal-spin 7s linear infinite; }
    .kal-discoball { position: absolute; top: 0; left: 50%; margin-left: -1.75rem; padding-top: 1.7rem; font-size: 3.5rem; line-height: 1; transform-origin: 50% 0; animation: kal-swing 2s ease-in-out infinite alternate; filter: drop-shadow(0 0 18px rgba(255, 255, 255, 0.8)); }
    .kal-discoball::before { content: ""; position: absolute; left: 50%; top: 0; width: 2px; height: 1.9rem; background: rgba(0, 0, 0, 0.6); }
    .kal-dancers { position: absolute; z-index: 1; left: 0; right: 0; bottom: calc(var(--kal-bottom, 0px) + 0.2rem); display: flex; justify-content: space-around; font-size: 3.4rem; line-height: 1; }
    .kal-dancers span { animation: kal-dance 0.5s ease-in-out infinite alternate; }
    .kal-dancers span:nth-child(2) { animation-delay: -0.25s; }
    @keyframes kal-spin { to { transform: rotate(360deg); } }
    @keyframes kal-swing { from { transform: rotate(-7deg); } to { transform: rotate(7deg); } }
    @keyframes kal-dance { from { transform: translateY(0) rotate(-12deg); } to { transform: translateY(-16px) rotate(12deg); } }

    /* 24: God jul */
    .kal-godjul { font-size: clamp(3rem, 13vw, 8rem); font-weight: bold; line-height: 1; letter-spacing: 0.02em; text-align: center; background: linear-gradient(90deg, #ffd34d, #fff, #7dffb0, #7fd4ff, #ff8fb1, #ffd34d); background-size: 300% 100%; -webkit-background-clip: text; background-clip: text; color: transparent; -webkit-text-fill-color: transparent; filter: drop-shadow(0 4px 0 rgba(0, 0, 0, 0.35)); animation: kal-shine 3s linear infinite, kal-pop 0.6s ease-in-out infinite alternate; }
    @keyframes kal-shine { to { background-position: 300% 0; } }
    @keyframes kal-pop { to { transform: scale(1.06) rotate(-2deg); } }
    @media (max-width: 767px) {
      /* Make room on phones for the last days: the countdown goes two by two */
      html.dag-21 .clock, html.dag-24 .clock { grid-template-columns: 1fr 1fr; gap: 1rem 2rem; }
      html.dag-24 .cheer { padding: 0 0.75rem; font-size: 1.15rem; line-height: 1.5rem; text-align: center; }
    }

    /* Today's door, zen mode and the pointer to the cards */
    .kal-ui { position: fixed; top: 2.5rem; right: 0.75rem; z-index: 20; display: flex; flex-direction: column; align-items: flex-end; gap: 0.4rem; font-size: 0.85rem; }
    .kal-ui[hidden], .kal-luke[hidden], .kal-more[hidden] { display: none; }
    .kal-luke { max-width: 60vw; padding: 0.25rem 0.7rem; border-radius: 999px; background: rgba(0, 0, 0, 0.3); color: white; font-weight: bold; text-align: right; }
    .kal-calm { padding: 0.3rem 0.8rem; border: 0; border-radius: 999px; background: white; color: #490418; font: inherit; font-weight: bold; cursor: pointer; }
    .kal-more { position: fixed; z-index: 12; left: 50%; bottom: calc(var(--kal-bottom, 0px) + 0.6rem); transform: translateX(-50%); padding: 0.3rem 0.9rem; border: 0; border-radius: 999px; background: rgba(0, 0, 0, 0.45); color: white; font: inherit; font-size: 0.85rem; font-weight: bold; cursor: pointer; transition: opacity 0.3s; animation: kal-nudge 1.2s ease-in-out infinite alternate; }
    .kal-more.is-gone { opacity: 0; pointer-events: none; }
    @keyframes kal-nudge { to { transform: translateX(-50%) translateY(4px); } }

    /* Test panel */
    .kal-debug { position: fixed; left: 0.75rem; bottom: 3.25rem; z-index: 100; width: 15.5rem; padding: 0.6rem; border-radius: 0.5rem; background: rgba(15, 15, 20, 0.94); color: #eee; font: 12px/1.4 system-ui, sans-serif; }
    .kal-debug header { display: flex; justify-content: space-between; align-items: center; cursor: move; touch-action: none; }
    .kal-debug.is-folded .kal-debug-body { display: none; }
    .kal-debug-body { margin-top: 0.5rem; }
    .kal-debug button { border: 1px solid #555; border-radius: 0.25rem; background: #2a2a33; color: inherit; font: inherit; cursor: pointer; }
    .kal-debug header button { width: 1.5rem; }
    .kal-debug-step { display: flex; align-items: center; gap: 0.4rem; margin-bottom: 0.4rem; }
    .kal-debug-step button { flex: none; width: 2rem; height: 2rem; font-size: 1.2rem; }
    .kal-debug-day { flex: 1; text-align: center; font-weight: bold; }
    .kal-debug-grid { display: grid; grid-template-columns: repeat(8, 1fr); gap: 3px; margin: 0.5rem 0; }
    .kal-debug-grid button { padding: 0.25rem 0; }
    .kal-debug-grid button.is-on { background: #1f9d55; border-color: #1f9d55; color: white; }
    .kal-debug-grid button.is-cursor { outline: 2px solid #ffd34d; }
    .kal-debug-row { display: flex; gap: 3px; }
    .kal-debug-row button { flex: 1; padding: 0.25rem 0; }
    .kal-debug p { margin: 0.5rem 0 0; color: #aaa; }
    .kal-debug p.kal-debug-mode { color: #ffd34d; }
  `;
  document.head.append(style);

  if (testing) buildPanel();
  apply();
})();
