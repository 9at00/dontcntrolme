// @description Undoes server mute and deafen, rejoins when disconnected, and can pin you to a voice channel / يفك الميوت والدفن، ويرجعك للروم إذا فصلوك، ويثبتك فيه
// @version 1.3.1
// @author 9at & Claude
// @permissions gateway gateway-send discord-write
// @platform desktop
// @min-sunbird 2026.12.21
// Free for anyone to use, change and share.

(() => {
  const LIMIT = 5; // automatic actions allowed per WINDOW, so a fight with a moderator can't spam Discord
  const WINDOW = 30000;

  const TEXT = {
    ar: {
      noMute: "ما عندك صلاحية تفك الميوت في هذا السيرفر",
      noDeafen: "ما عندك صلاحية تفك الدفن في هذا السيرفر",
      failed: "ما قدرت أرجعك للروم، ممكن يكون مقفل أو ممتلئ",
      kicked: "انفصلت مرات كثيرة، وقفت الرجوع التلقائي",
      moved: "نقلوك مرات كثيرة، وقفت الرجوع التلقائي",
      pinned: "ثبتك في الروم، إذا أحد نقلك برجعك",
      unpinned: "شلت التثبيت",
      pin: "ثبتني هنا",
      unpin: "شيل التثبيت",
    },
    en: {
      noMute: "You don't have permission to undo mutes in this server",
      noDeafen: "You don't have permission to undo deafens in this server",
      failed: "Couldn't get you back in, the channel may be locked or full",
      kicked: "Disconnected too many times, stopped rejoining",
      moved: "Moved too many times, stopped going back",
      pinned: "Pinned. You'll go back here if someone moves you",
      unpinned: "Unpinned",
      pin: "Pin me here",
      unpin: "Unpin me",
    },
  };

  // Sunbird reads titles once, so they carry both languages. Language covers messages and menus.
  const settings = phoenix.settings.define({
    language: {
      type: "select",
      title: "Language / اللغة",
      description: "Messages and right-click menu / الرسائل وقائمة كلك يمين",
      options: [{ value: "ar", label: "العربية" }, { value: "en", label: "English" }],
      default: "ar",
      onChange: (language) => addMenu(language),
    },
    delay: {
      type: "slider",
      title: "Delay (seconds) / التأخير (ثواني)",
      description: "Wait before each action, from 0.5 to 2 / الانتظار قبل كل حركة، من 0.5 إلى 2",
      min: 0.5,
      max: 2,
      step: 0.1,
      default: 1,
    },
    unmute: { type: "switch", title: "Undo server mute / فك الميوت", description: "Needs Mute Members / يحتاج صلاحية Mute Members", default: true },
    undeafen: { type: "switch", title: "Undo server deafen / فك الدفن", description: "Needs Deafen Members / يحتاج صلاحية Deafen Members", default: true },
    rejoin: { type: "switch", title: "Rejoin / الرجوع للروم", description: "When someone disconnects you / إذا أحد فصلك من الروم", default: true },
  });
  const delay = () => Math.min(2, Math.max(0.5, Number(settings.delay) || 1)) * 1000;
  const text = (key) => (TEXT[settings.language] ?? TEXT.ar)[key];

  let session = null; // this client's gateway session, so voice on a phone is left alone
  let mine = null; // { guild, channel } this client is in
  let selfMuted = false;
  let server = { mute: false, deaf: false };
  let denied = {}; // "guild:mute" -> true after Discord refused, until that mute is lifted
  let fixing = false;
  let returning = null; // { guild, channel, from, since, dropped } while going back
  let guard = null; // the trip whose outgoing voice states are redirected, until its toggles are done
  let pinned = phoenix.storage.get("pinned") ?? null; // channel id
  let lastOwn = -Infinity; // when the client last sent its voice state without us asking
  let onFrame = null; // called when the client next sends its voice state
  let unloaded = false;
  const recent = {};

  function allowed(kind) {
    const now = Date.now();
    const times = (recent[kind] = (recent[kind] ?? []).filter((t) => now - t < WINDOW));
    if (times.length >= LIMIT) return false;
    times.push(now);
    return true;
  }

  // ---- server mute and deafen ----

  const pendingFix = () =>
    mine &&
    ["mute", "deaf"].find((key) =>
      server[key] && settings[key === "mute" ? "unmute" : "undeafen"] && !denied[`${mine.guild}:${key}`]);

  async function fix() {
    if (fixing) return;
    fixing = true;
    let failures = 0;
    // Waits before every look, so the last wait also covers a mute given while the previous one was undone
    for (;;) {
      await phoenix.sleep(delay());
      const key = pendingFix();
      if (!key || unloaded) break;
      if (!allowed("fix")) {
        await phoenix.sleep(3000);
        continue;
      }
      const { guild } = mine;
      server[key] = false; // before the request, so an event that arrives during it wins
      let status = 0;
      try {
        const res = await phoenix.discord.patch(`/guilds/${guild}/members/${phoenix.here().userId}`, { [key]: false });
        status = res.status;
        if (res.ok) {
          failures = 0;
          continue;
        }
      } catch (err) {
        phoenix.log.error(err);
      }
      if (mine?.guild !== guild) continue;
      server[key] = true;
      if (status === 403) {
        denied[`${guild}:${key}`] = true;
        phoenix.ui.toast(text(key === "mute" ? "noMute" : "noDeafen"));
        continue;
      }
      phoenix.log.warn(`undo ${key}: HTTP ${status}`);
      if (++failures === 3) break; // the next voice event tries again
      await phoenix.sleep(3000);
    }
    fixing = false;
  }

  // ---- rejoin ----

  // Presses Discord's own button, then waits until the client has told the server about it
  async function press(button) {
    const sent = new Promise((resolve) => (onFrame = resolve));
    await phoenix.discord.voice(button);
    await Promise.race([sent, phoenix.sleep(1000)]);
  }

  // Toggling mute twice makes the client send its voice state, which joins the channel in it.
  // After a disconnect that is still the old channel, because the event was dropped. After a
  // move it is the new one, and onSend redirects it.
  async function comeBack(trip) {
    try {
      await phoenix.sleep(delay());
      if (returning !== trip) return;
      if (trip.dropped && !settings.rejoin) return giveUp(false);
      trip.pressing = true;
      const button = selfMuted ? "toggleDeafen" : "toggleMute";
      try {
        await press(button);
        await arrival(trip, 1000);
      } finally {
        await press(button); // always, so the mute state ends up as it was
      }
      await arrival(trip, 3000);
      if (returning === trip) giveUp(true);
    } catch (err) {
      phoenix.log.error(err);
      if (returning === trip) giveUp(true);
    } finally {
      if (guard === trip) guard = null;
    }
  }

  async function arrival(trip, ms) {
    for (let waited = 0; waited < ms && returning === trip; waited += 50) await phoenix.sleep(50);
  }

  function goBack(to, from, dropped) {
    returning = guard = { guild: to.guild, channel: to.channel, from, since: Date.now(), dropped };
    comeBack(returning);
  }

  // Hands the client the disconnect it never saw, so it doesn't show a call that is gone
  function giveUp(tell) {
    const trip = returning;
    returning = guard = null;
    if (!trip) return;
    if (trip.dropped) {
      mine = null;
      phoenix.enqueue(phoenix.gateway.voiceStateUpdate, trip.dropped);
    }
    if (tell) phoenix.ui.toast(text("failed"));
  }

  // ---- events ----

  // Returns false when the event is a disconnect the client should not see
  function readOwn(state) {
    const channel = state.channel_id ?? null;
    if (!session && channel && channel === mine?.channel) session = state.session_id;
    if (!session || state.session_id !== session) {
      if (channel) mine = null; // voice moved to another device
      return true;
    }

    if (channel) {
      const home = returning ?? mine;
      // A move right after the client spoke up is the user's own, also when another plugin redirected it
      const own = Date.now() - lastOwn < 1000;
      const movedOut = !own && pinned && home?.channel === pinned && channel !== pinned && state.guild_id === home.guild;
      if (returning && channel !== returning.channel && channel !== returning.from && !returning.pressing) recent.rejoin?.pop(); // never went back
      if (returning && (channel === returning.channel || channel !== returning.from)) returning = null;
      mine = state.guild_id ? { guild: state.guild_id, channel } : null;
      selfMuted = !!(state.self_mute || state.self_deaf);
      server = { mute: !!state.mute, deaf: !!state.deaf };
      for (const key of ["mute", "deaf"]) if (mine && !server[key]) delete denied[`${mine.guild}:${key}`];
      if (pendingFix()) fix();
      if (movedOut && !returning) {
        if (allowed("rejoin")) goBack(home, channel);
        else phoenix.ui.toast(text("moved"));
      }
      return true;
    }

    // Leaving the old server can be reported after joining the new one
    if (!returning && mine && state.guild_id && state.guild_id !== mine.guild) return true;
    if (returning?.dropped) return false; // a second copy of the same disconnect
    const home = returning ?? mine;
    returning = guard = null;
    if (!home || !settings.rejoin) {
      mine = null;
      return true;
    }
    if (!allowed("rejoin")) {
      mine = null;
      phoenix.ui.toast(text("kicked"));
      return true;
    }
    goBack(home, mine?.channel, state); // moved and then disconnected: the client is still in `mine`
    return false;
  }

  const isMe = (state) => state.user_id === phoenix.here().userId;

  phoenix.gateway.onSend(4, (state) => {
    onFrame?.();
    if (!guard) lastOwn = Date.now();
    const channel = state.channel_id ?? null;
    if (guard) {
      const ours = channel ? channel === guard.from : guard.dropped;
      // While waiting, a leave right after the disconnect is the client noticing its audio
      // connection close. A later one is the user, who then stays out.
      if (!guard.pressing && !channel && ours && Date.now() - guard.since < 1000) return false;
      if (guard.pressing && ours) {
        state.channel_id = guard.channel;
        state.guild_id = guard.guild;
        return;
      }
      if (channel !== guard.channel && !(channel && ours)) {
        if (guard.dropped && returning === guard) giveUp(false);
        returning = guard = null;
      }
    }
    selfMuted = !!(state.self_mute || state.self_deaf);
    mine = channel && state.guild_id ? { guild: state.guild_id, channel } : null;
  });

  // ---- pin ----

  function pin(channel) {
    pinned = channel;
    if (!channel && returning && !returning.dropped && !returning.pressing) returning = guard = null;
    phoenix.storage.set("pinned", channel);
    phoenix.ui.toast(text(channel ? "pinned" : "unpinned"));
  }

  let rows = [];
  function addMenu(language) {
    for (const remove of rows) remove?.();
    const { pin: pinLabel, unpin: unpinLabel } = TEXT[language] ?? TEXT.ar;
    const place = { side: "after", row: "copy-link" };
    rows = [
      phoenix.ui.addMenuAction?.({
        target: "channel",
        label: pinLabel,
        place,
        visible: (ctx) => ctx.id === mine?.channel && ctx.id !== pinned,
        onPress: (ctx) => pin(ctx.id),
      }),
      phoenix.ui.addMenuAction?.({
        target: "channel",
        label: unpinLabel,
        place,
        visible: (ctx) => ctx.id === pinned,
        onPress: () => pin(null),
      }),
    ];
  }
  addMenu(settings.language);

  const hook = (name, before) => {
    const event = phoenix.gateway[name];
    if (event) phoenix.hook(event, { before });
    else phoenix.log.warn(`${name} is missing in this build`);
  };

  hook("ready", (data) => {
    if (data.user?.id && phoenix.here().userId && data.user.id !== phoenix.here().userId) return;
    session = data.session_id ?? null;
  });
  hook("voiceStateUpdate", (state) => {
    if (isMe(state) && !readOwn(state)) return false;
  });
  hook("voiceStateUpdateBatch", (data) => {
    const states = data.voice_states ?? [];
    const kept = states.filter((state) => {
      if (!isMe(state)) return true;
      return readOwn({ ...state, guild_id: state.guild_id ?? data.guild_id });
    });
    if (kept.length !== states.length) return { ...data, voice_states: kept };
  });
  hook("guildDelete", (data) => {
    if (data.unavailable || data.id !== mine?.guild) return;
    if (returning) giveUp(false);
    mine = null;
  });

  phoenix.onAccountSwitch?.(() => {
    if (returning) giveUp(false);
    session = mine = null;
  });
  phoenix.onUnload(() => {
    unloaded = true;
    if (returning) giveUp(false);
  });
})();
