import { useMemo, useState } from "react";

const reads = {
  rush: ["Быстрые выходы → ранняя граната и удержание", "Fast hits → early utility and hold"],
  push: ["Агрессия CT → выждать и принять пуш", "CT aggression → wait for the push"],
  bait: ["Ложное давление → ждать подтверждения", "Decoys → wait for confirmation"],
  denied: ["Сорванные выходы → сменить акцент", "Failed entries → vary the hit"],
  site: ["Повторные атаки → усилить защиту", "Repeated attacks → reinforce"],
};

export function readLabel(read, ru) {
  return read.lane + " · " + reads[read.kind][ru ? 0 : 1] + " (" + read.count + "/" + read.rounds + ")";
}

const groups = {
  unitHold: "angle",
  cedeSite: "call",
  closeSite: "angle",
  revenge: "angle",
  respectAngle: "angle",
  syncCall: "pair",
  abortPair: "call",
  flashTiming: "pair",
  guardWeapon: "pair",
  retrieveAWP: "pair",
  pickup: "pair",
  lateStop: "pair",
  scopeIn: "angle",
  rescope: "angle",
  bolt: "angle",
  escapeFire: "angle",
  denyPlant: "sound",
  waitForCover: "pair",
  kitDrop: "pair",
  kitPickup: "pair",
  holdFire: "pair",
  handoff: "pair",
  stash: "call",
  retrieve: "call",
  recoverC4: "call",
  arrival: "angle",
  giveWay: "pair",
  cutCall: "sound",
  countError: "sound",
  fakePlan: "call",
  showFake: "pair",
  fakeGo: "call",
  rivalRead: "call",
  counterPair: "pair",
  abortHit: "call",
  playClock: "angle",
  fakeTap: "sound",
  strafe: "angle",
  smokeBurst: "angle",
  planPeek: "angle",
  duelAngle: "angle",
  proAngle: "angle",
  splitAngles: "pair",
  falseRead: "sound",
  lostFocus: "angle",
  hesitate: "angle",
  deepHold: "call",
  antiPush: "call",
  setFlash: "pair",
  supportPeek: "pair",
  coverRequest: "pair",
  repeatPeek: "angle",
  offAngle: "angle",
  portal: "sound",
  holdPair: "pair",
  counterCall: "call",
  duckPeek: "angle",
  fastPeek: "angle",
  respectAngle: "angle",
  baitAWP: "angle",
  wideSwing: "angle",
  slice: "angle",
  dodgeFlash: "angle",
  sprayCrouch: "angle",
  plantChoice: "call",
  tapCall: "sound",

  pairSwing: "pair",
  lateSwing: "pair",
  crossfire: "pair",
  doublePeek: "pair",
  guardReload: "pair",
  tradeRun: "pair",
  flashSwing: "pair",
  isolate: "angle",
  scopeLine: "angle",
  flank: "angle",
  missedAngle: "angle",
  panic: "angle",
  fakePlant: "sound",
  boost: "pair",
  jump: "angle",
  heard: "sound",
  fakeSteps: "sound",
  shoulder: "angle",
  preAim: "angle",
  entryCall: "call",
  helpCall: "call",
  swingCall: "call",
  redirect: "call",
};
const options = {
  pair: ["Связки", "Pairs"],
  call: ["Капитан", "Captain"],
  sound: ["Звук", "Sound"],
  angle: ["Углы", "Angles"],
};
const labels = {
  unitHold: ["Занимает позицию в расстановке CT", "Takes CT setup position"],
  cedeSite: ["Отдаёт плент под ретейк", "Falls back for retake"],
  closeSite: ["Перекрывает вход", "Covers the entrance"],
  revenge: ["Ищет повторную дуэль", "Seeks a rematch"],
  respectAngle: ["Осторожнее после прошлых смертей", "Plays safer after past deaths"],
  syncCall: ["Готовит парный выход", "Plans paired entry"],
  abortPair: ["Отменяет парный выход", "Cancels paired entry"],
  flashTiming: ["Выходит под флешку", "Times swing with flash"],
  guardWeapon: ["Прикрывает оружие", "Covers dropped gun"],
  retrieveAWP: ["Идёт за AWP", "Moves to recover AWP"],
  pickup: ["Подбирает оружие", "Picks up weapon"],
  lateStop: ["Союзник пересёк очередь", "Ally crossed a burst"],
  scopeIn: ["Включает прицел", "Scopes in"],
  rescope: ["Снова входит в прицел", "Scopes back in"],
  bolt: ["Передёргивает затвор", "Cycles bolt"],
  escapeFire: ["Выходит из огня", "Moves out of fire"],
  denyPlant: ["Проверяет плент по звуку установки", "Checks site on plant sound"],
  waitForCover: ["Ждёт прикрытия для установки", "Waits for cover to plant"],
  kitDrop: ["Потерял набор сапёра", "Dropped defuse kit"],
  kitPickup: ["Подобрал набор сапёра", "Picked up defuse kit"],
  holdFire: ["Не стреляет, на линии огня союзник", "Holds fire for teammate"],
  handoff: ["Передал C4", "Passed C4"],
  stash: ["Оставил C4 под охраной", "Left C4 under guard"],
  retrieve: ["Возвращается за C4", "Returns for C4"],
  recoverC4: ["Подобрал C4", "Recovered C4"],
  arrival: ["Ориентир по времени из демо", "Arrival benchmark from demos"],
  giveWay: ["Уступает проход напарнику", "Makes room for a teammate"],
  cutCall: ["Не успел передать контакт", "Killed before calling the contact"],
  countError: ["Ошибся в числе соперников", "Miscounted opponents"],
  fakePlan: ["Двое имитируют выход", "Two-player fake"],
  showFake: ["Шумит на ложном направлении", "Makes noise on the fake"],
  fakeGo: ["Начинают основной выход", "Commit to the real hit"],
  rivalRead: ["Ожидает повторный выход соперника", "Anticipates a repeated peek"],
  counterPair: ["Поддерживает выход против знакомого пика", "Swings against a repeated peek"],
  abortHit: ["Отменяет выход и меняет плент", "Cancels the hit and switches sites"],
  playClock: ["Играет от таймера бомбы", "Plays the bomb timer"],
  fakeTap: ["Имитирует разминирование", "Fakes the defuse"],
  strafe: ["Смещается между очередями", "Strafes between bursts"],
  smokeBurst: ["Даёт очередь через дым", "Fires a burst through smoke"],
  planPeek: ["Готовит выход на угол частых дуэлей", "Plans a peek at a frequent duel angle"],
  duelAngle: ["Держит угол частых дуэлей", "Holds a frequent duel angle"],
  proAngle: ["Держит угол из демо", "Holds an angle from a demo"],
  splitAngles: ["Делят углы при выходе", "Cover separate angles"],
  falseRead: ["Ошибается в оценке шума", "Misreads the sound"],
  lostFocus: ["На миг теряет концентрацию", "Loses focus"],
  hesitate: ["Медлит перед выходом", "Hesitates before peeking"],
  deepHold: ["Принимают выход из глубины", "Fall back to absorb the hit"],
  antiPush: ["Ждут агрессию защиты", "Wait for the CT push"],
  setFlash: ["Готовит флешку под выход", "Sets up an entry flash"],
  supportPeek: ["Выходит на размен", "Swings for a trade"],
  coverRequest: ["Просит прикрыть отход", "Calls for cover"],
  repeatPeek: ["Повторно выходит на тот же угол", "Repeeks the same angle"],
  offAngle: ["Меняет позицию после контакта", "Repositions after contact"],
  holdPair: ["Занимают перекрёстные углы", "Set a crossfire"],
  counterCall: ["Повторный контакт в прошлых раундах", "Repeated early contact"],
  duckPeek: ["Выход с приседом", "Crouch peek"],
  fastPeek: ["Выход на полной скорости", "Full-speed peek"],
  respectAngle: ["Держит опасный угол", "Holds a dangerous corner"],
  breach: ["Шум прохода", "Breach sound"],
  tracer: ["Выстрел", "Gunfire"],
  use: ["Открывает дверь", "Opens a door"],
  break: ["Ломает преграду", "Breaks a panel"],
  shot: ["Разбивает стекло выстрелом", "Shoots glass"],
  he: ["Взрыв разрушает преграду", "HE destroys panel"],
  baitAWP: ["Выманивает выстрел AWP", "Baiting the AWP"],
  wideSwing: ["Широкий выход", "Wide swing"],
  slice: ["Проверяет угол шагом", "Slow clear"],
  dodgeFlash: ["Отворачивается от флешки", "Turns from flash"],
  sprayCrouch: ["Приседает во время спрея", "Crouch spray"],
  plantChoice: ["Выбор места установки", "Plant choice"],
  tapCall: ["Выход на звук разминирования", "Peek on defuse sound"],

  pairSwing: ["Парный выход", "Paired peek"],
  lateSwing: ["Опоздал на выход", "Late peek"],
  crossfire: ["Перекрёстный огонь", "Crossfire"],
  doublePeek: ["Двойной пик", "Double peek"],
  guardReload: ["Прикрытие перезарядки", "Cover reload"],
  tradeRun: ["Выход на размен", "Trade attempt"],
  flashSwing: ["Выход под флешку", "Flash peek"],
  isolate: ["Изолирует дуэль", "Isolate duel"],
  scopeLine: ["Занимает линию AWP", "Take AWP line"],
  flank: ["Проверяет спину", "Flank check"],
  missedAngle: ["Пропустил угол", "Missed angle"],
  panic: ["Нервничает в клатче", "Clutch nerves"],
  fakePlant: ["Ложная установка", "Fake plant"],
  plant: ["Звук установки", "Plant sound"],
  boost: ["Подсадка", "Boost"],
  jump: ["Прыжок", "Jump"],
  step: ["Шаги", "Steps"],
  land: ["Приземление", "Landing"],
  pickup: ["Подбор оружия", "Pickup"],
  reload: ["Перезарядка", "Reload"],
  above: ["сверху", "above"],
  below: ["снизу", "below"],
  level: ["на своём уровне", "same level"],
  fakeSteps: ["Имитирует выход", "Fakes an entry"],
  shoulder: ["Джигл-пик из укрытия", "Jiggle peek"],
  preAim: ["Проверяет угол", "Clearing angle"],
  helpCall: ["Нужна помощь", "Send support"],
  swingCall: ["Вдвоём на перезарядку", "Double swing on reload"],
  entryCall: ["Ускорить выход после фрага", "Speed up after a pick"],
  redirect: ["Сменить плент", "Rotate"],
};

export function DecisionReview({ round, ru, at, jump }) {
  const [filter, setFilter] = useState(null);
  const [side, setSide] = useState("all");
  const { events, players } = useMemo(() => {
    const players = new Map();
    for (const key of ["teamA", "teamB"])
      for (const player of round.startLoadouts[key])
        players.set(player.id, { name: player.nickname, side: round.sides[key] });
    const events = (round.actions ?? []).filter((a) => groups[a.kind]);
    for (const e of round.timeline)
      if (e.redirect) events.push({ kind: "redirect", id: e.actorId, at: e.elapsed, lane: e.redirect });
    return { events: events.sort((a, b) => a.at - b.at), players };
  }, [round]);
  const lang = ru ? 0 : 1;
  const types = Object.keys(options);
  const selected = events.filter((e) => side === "all" || players.get(e.id)?.side === side);
  const active = filter ?? types.find((k) => selected.some((e) => groups[e.kind] === k));
  const rows = selected.filter((e) => groups[e.kind] === active);
  const index = rows.findLastIndex((e) => e.at <= at);
  const previous = rows.findLast((e) => e.at < at);
  const start = Math.max(0, Math.min(index - 1, rows.length - 4));
  const plans = Object.entries(round.plans ?? {}).filter(
    ([k, p]) => (p.read || p.opener || p.sniper) && (side === "all" || round.sides[k] === side),
  );
  if (!events.length && !plans.length) return null;
  function describe(e) {
    if (e.kind === "portal") return labels[e.cause][lang] + " · " + e.key;
    if (e.kind === "heard") return [labels[e.cue][lang], labels[e.band][lang], e.lane].join(" · ");
    return [
      labels[e.kind][lang],
      e.kind === "rivalRead" && players.get(e.target)?.name,
      e.kind === "countError" && String(e.count),
      e.kind === "fakeGo" &&
        (e.confirmed ? (ru ? "по контакту" : "contact confirmed") : ru ? "по времени" : "on schedule"),
      e.kind === "arrival" &&
        e.end + (ru ? " с" : "s") + " · " + e.samples + (ru ? " наблюд." : " observations"),
      e.kind === "pickup" && e.weapon,
      e.area,
      e.lane,
      (e.to || e.base) && players.get(e.to ?? e.base)?.name,
      e.top && !e.cancelled && (ru ? "на ящик" : "onto box"),
      e.kind === "preAim" && "№" + e.side,
    ]
      .filter(Boolean)
      .join(" · ");
  }
  return (
    <section className="decision-review">
      <header>
        <b>{ru ? "Разбор решений" : "Decision review"}</b>
        <select aria-label={ru ? "Сторона" : "Side"} value={side} onChange={(e) => setSide(e.target.value)}>
          <option value="all">{ru ? "Обе стороны" : "Both sides"}</option>
          <option>CT</option>
          <option>T</option>
        </select>
        {types.map((k) => (
          <button key={k} aria-pressed={active === k} onClick={() => setFilter(k)}>
            {options[k][lang]} · {selected.filter((e) => groups[e.kind] === k).length}
          </button>
        ))}
      </header>
      {plans.map(([key, p]) => (
        <small key={key}>
          <b>
            {round.sides[key]} · {p.captain}
          </b>{" "}
          {p.read && readLabel(p.read, ru)}
          {p.opener && (
            <>
              {" "}
              · {ru ? "Первым идёт" : "First in"} {players.get(p.opener)?.name} · ≈{p.arrival}s
            </>
          )}
          {p.sniper && (
            <>
              {" "}
              · AWP {p.sniper.lane} ×{p.sniper.count} → {ru ? "контрфлешка" : "counter-flash"}
            </>
          )}
        </small>
      ))}
      <div className="decision-list">
        {rows.slice(start, start + 4).map((e, i) => (
          <button
            key={start + i}
            data-side={players.get(e.id)?.side}
            aria-pressed={index === start + i}
            onClick={() => jump(e.at)}
          >
            <time>{e.at.toFixed(2)}s</time>
            <strong>{players.get(e.id)?.name}</strong>
            <span>{describe(e)}</span>
          </button>
        ))}
        {!rows.length && (
          <small>{ru ? "В этом раунде таких событий нет" : "No matching events this round"}</small>
        )}
      </div>
      {!!rows.length && (
        <footer>
          <button disabled={!previous} onClick={() => jump(previous.at)}>
            ‹ {ru ? "Назад" : "Back"}
          </button>
          <small>
            {ru
              ? "Выбери событие, чтобы остановить повтор на этом моменте"
              : "Select an event to pause there"}
          </small>
          <button disabled={index === rows.length - 1} onClick={() => jump(rows[index + 1].at)}>
            {ru ? "Дальше" : "Next"} ›
          </button>
        </footer>
      )}
    </section>
  );
}
