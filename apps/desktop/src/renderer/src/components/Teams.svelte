<script lang="ts">
  import { DEFAULT_SCENE_SETS, rosterOf, type Player, type School } from '@project-esports/shared';
  import { assetUrl, importImage } from '../lib/assets.js';
  import { run } from '../lib/commands.js';
  import { app } from '../lib/state.svelte.js';

  const people = $derived(app.people);
  let schoolId = $state<string | null>(null);
  const school = $derived(people.schools.find((s) => s.id === schoolId) ?? people.schools[0] ?? null);
  const teams = $derived(people.teams.filter((t) => t.schoolId === school?.id));
  const players = $derived(people.players.filter((p) => p.schoolId === school?.id));
  let playerId = $state<string | null>(null);
  const player = $derived(players.find((p) => p.id === playerId) ?? null);

  // Keep what is picked on something that is still there.
  $effect(() => {
    if (school && schoolId !== school.id) schoolId = school.id;
    if (playerId && !players.some((p) => p.id === playerId)) playerId = null;
  });

  const games = DEFAULT_SCENE_SETS;
  const gameName = (id: string) => games.find((g) => g.id === id)?.name ?? id;

  async function addSchool() {
    const made = await run('people.addSchool', { name: 'New school' });
    if (made) schoolId = made.id;
  }

  async function addPlayer() {
    if (!school) return;
    const made = await run('people.addPlayer', { schoolId: school.id, handle: 'New player' });
    if (made) playerId = made.id;
  }

  async function pickImage(what: 'logo' | 'photo', e: Event & { currentTarget: HTMLInputElement }) {
    const file = e.currentTarget.files?.[0];
    e.currentTarget.value = '';
    if (!file) return;
    const asset = await importImage(file);
    if (!asset) return;
    if (what === 'logo' && school) await run('people.updateSchool', { id: school.id, logo: asset.file });
    if (what === 'photo' && player) await run('people.updatePlayer', { id: player.id, photo: asset.file });
  }

  const colorKeys = ['primary', 'secondary', 'accent'] as const;
  const setColor = (s: School, key: (typeof colorKeys)[number], value: string) =>
    run('people.updateSchool', { id: s.id, colors: { ...s.colors, [key]: value } });

  const inTeam = (teamId: string, p: Player) =>
    people.teams.find((t) => t.id === teamId)?.roster.includes(p.id) ?? false;
</script>

<div class="teams">
  <aside class="schools">
    <div class="head">
      <span class="label">SCHOOLS</span>
      <button onclick={addSchool}>+ Add</button>
    </div>
    {#each people.schools as s (s.id)}
      <button class="school" class:on={s.id === school?.id} onclick={() => (schoolId = s.id)}>
        {#if s.logo}
          <img src={assetUrl(s.logo)} alt="" />
        {:else}
          <span class="badge" style:background={s.colors.primary}>{s.short.slice(0, 3)}</span>
        {/if}
        <span class="who"><b>{s.short}</b><small>{s.name}</small></span>
      </button>
    {/each}
    {#if !people.schools.length}
      <p class="hint">Add your school first, then the players.</p>
    {/if}
  </aside>

  {#if school}
    <section class="school-detail">
      <div class="row top">
        <label class="logo">
          {#if school.logo}
            <img src={assetUrl(school.logo)} alt="School logo" />
          {:else}
            <span class="badge big" style:background={school.colors.primary}>{school.short.slice(0, 3)}</span>
          {/if}
          <input type="file" accept="image/*" hidden onchange={(e) => pickImage('logo', e)} />
        </label>
        <div class="fields">
          <label
            >Name<input
              value={school.name}
              onchange={(e) => run('people.updateSchool', { id: school.id, name: e.currentTarget.value })}
            /></label
          >
          <div class="two">
            <label
              >Short<input
                value={school.short}
                maxlength="12"
                onchange={(e) => run('people.updateSchool', { id: school.id, short: e.currentTarget.value })}
              /></label
            >
            <label
              >Town<input
                value={school.town}
                onchange={(e) => run('people.updateSchool', { id: school.id, town: e.currentTarget.value })}
              /></label
            >
          </div>
          <div class="colors">
            {#each colorKeys as key (key)}
              <label title={key}
                ><input
                  type="color"
                  value={school.colors[key]}
                  onchange={(e) => setColor(school, key, e.currentTarget.value)}
                /></label
              >
            {/each}
            <button
              class="danger"
              onclick={() => {
                if (confirm(`Remove ${school.name} with its teams and players?`))
                  run('people.removeSchool', { id: school.id });
              }}>Remove school</button
            >
          </div>
        </div>
      </div>

      <div class="label">TEAMS</div>
      <div class="teamrow">
        {#each teams as t (t.id)}
          <div class="team">
            <span class="game">{gameName(t.game)}</span>
            <input
              class="tname"
              value={t.name}
              onchange={(e) => run('people.updateTeam', { id: t.id, name: e.currentTarget.value })}
            />
            <span class="count">{rosterOf(people, t.id).length}</span>
            <button title="Remove this team" onclick={() => run('people.removeTeam', { id: t.id })}>✕</button>
          </div>
        {/each}
        <select
          class="addteam"
          value=""
          onchange={(e) => {
            if (e.currentTarget.value)
              run('people.addTeam', { schoolId: school.id, game: e.currentTarget.value });
            e.currentTarget.value = '';
          }}
        >
          <option value="">+ Team for a game…</option>
          {#each games as g (g.id)}<option value={g.id}>{g.name}</option>{/each}
        </select>
      </div>

      <div class="label">PLAYERS</div>
      <div class="players">
        <div class="list">
          {#each players as p (p.id)}
            <button class="player" class:on={p.id === playerId} onclick={() => (playerId = p.id)}>
              {#if p.photo}<img src={assetUrl(p.photo)} alt="" />{:else}<span class="dot"></span>{/if}
              <span class="who"><b>{p.handle}</b><small>{p.role || p.fullName}</small></span>
            </button>
          {/each}
          <button class="addplayer" onclick={addPlayer}>+ Add player</button>
        </div>

        {#if player}
          <div class="detail">
            <label class="photo">
              {#if player.photo}
                <img src={assetUrl(player.photo)} alt="Player" />
              {:else}
                <span class="drop">Add a photo</span>
              {/if}
              <input type="file" accept="image/*" hidden onchange={(e) => pickImage('photo', e)} />
            </label>
            <div class="fields">
              <label
                >Name on screen<input
                  value={player.handle}
                  onchange={(e) =>
                    run('people.updatePlayer', { id: player.id, handle: e.currentTarget.value })}
                /></label
              >
              <div class="two">
                <label
                  >Full name<input
                    value={player.fullName}
                    onchange={(e) =>
                      run('people.updatePlayer', { id: player.id, fullName: e.currentTarget.value })}
                  /></label
                >
                <label
                  >Role<input
                    value={player.role}
                    onchange={(e) =>
                      run('people.updatePlayer', { id: player.id, role: e.currentTarget.value })}
                  /></label
                >
              </div>
              <label
                >Said like<input
                  value={player.saying}
                  placeholder="For the casters"
                  onchange={(e) =>
                    run('people.updatePlayer', { id: player.id, saying: e.currentTarget.value })}
                /></label
              >
              <label
                >Note<input
                  value={player.note}
                  onchange={(e) => run('people.updatePlayer', { id: player.id, note: e.currentTarget.value })}
                /></label
              >

              {#if teams.length}
                <span class="label">IN TEAMS</span>
                <div class="chips">
                  {#each teams as t (t.id)}
                    <label class="chip" class:on={inTeam(t.id, player)}>
                      <input
                        type="checkbox"
                        checked={inTeam(t.id, player)}
                        onchange={(e) =>
                          run('people.setRoster', {
                            teamId: t.id,
                            playerId: player.id,
                            inTeam: e.currentTarget.checked,
                          })}
                      />
                      {gameName(t.game)}
                    </label>
                  {/each}
                </div>
              {/if}

              <button
                class="danger"
                onclick={() => {
                  if (confirm(`Remove ${player.handle}?`)) run('people.removePlayer', { id: player.id });
                }}>Remove player</button
              >
            </div>
          </div>
        {/if}
      </div>
    </section>
  {:else}
    <section class="empty"><p class="hint">Add a school to start.</p></section>
  {/if}
</div>

<style>
  .teams {
    flex: 1;
    min-width: 0;
    display: grid;
    grid-template-columns: 250px minmax(0, 1fr);
    gap: 14px;
    padding: 14px 16px;
    overflow: hidden;
  }
  .schools {
    display: flex;
    flex-direction: column;
    gap: 5px;
    overflow: auto;
  }
  .head {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .head .label {
    flex: 1;
  }
  .head button {
    padding: 3px 8px;
    font-size: 11px;
  }
  .school,
  .player {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 8px;
    border-color: transparent;
    background: var(--panel-2);
    text-align: left;
  }
  .school.on,
  .player.on {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 12%, var(--panel-2));
  }
  .who {
    display: flex;
    flex-direction: column;
    line-height: 1.25;
    min-width: 0;
  }
  .who small {
    font-size: 10px;
    color: var(--muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .badge {
    display: grid;
    place-items: center;
    width: 30px;
    height: 30px;
    border-radius: 7px;
    font-size: 11px;
    font-weight: 800;
    color: #fff;
  }
  .badge.big {
    width: 74px;
    height: 74px;
    font-size: 20px;
  }
  .school img,
  .player img {
    width: 30px;
    height: 30px;
    object-fit: cover;
    border-radius: 7px;
    background: #000;
  }
  .school-detail,
  .empty {
    display: flex;
    flex-direction: column;
    gap: 10px;
    overflow: auto;
    padding-right: 4px;
    /* Fields stay readable instead of stretching across a 1080p window. */
    max-width: 1000px;
  }
  .row.top {
    display: flex;
    gap: 12px;
  }
  .logo,
  .photo {
    cursor: pointer;
    flex: none;
  }
  .logo img {
    width: 74px;
    height: 74px;
    object-fit: contain;
    background: var(--panel-2);
    border-radius: 10px;
    padding: 4px;
  }
  .photo img,
  .photo .drop {
    width: 130px;
    height: 170px;
    object-fit: cover;
    border-radius: 10px;
    background: var(--panel-2);
    display: grid;
    place-items: center;
    font-size: 11px;
    color: var(--muted);
    text-align: center;
  }
  .fields {
    display: flex;
    flex-direction: column;
    gap: 7px;
    flex: 1;
    min-width: 0;
  }
  label {
    display: flex;
    flex-direction: column;
    gap: 3px;
    font-size: 11px;
    color: var(--muted);
    min-width: 0;
  }
  input {
    padding: 5px 7px;
    font-size: 13px;
  }
  .two {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 7px;
  }
  .colors {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .colors input[type='color'] {
    width: 34px;
    height: 26px;
    padding: 1px;
    cursor: pointer;
  }
  .teamrow {
    display: flex;
    flex-wrap: wrap;
    gap: 7px;
  }
  .team {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 4px 6px;
    border-radius: 8px;
    background: var(--panel-2);
  }
  .game {
    font-size: 11px;
    font-weight: 700;
    color: var(--muted);
  }
  .tname {
    width: 130px;
    padding: 3px 6px;
    font-size: 12px;
  }
  .count {
    font-size: 11px;
    padding: 0 6px;
    border-radius: 7px;
    background: var(--panel);
  }
  .team button,
  .addteam {
    padding: 3px 8px;
    font-size: 11px;
  }
  .players {
    display: grid;
    grid-template-columns: 240px minmax(0, 1fr);
    gap: 12px;
    min-height: 0;
  }
  .list {
    display: flex;
    flex-direction: column;
    gap: 5px;
    overflow: auto;
  }
  .dot {
    width: 30px;
    height: 30px;
    border-radius: 7px;
    background: var(--panel);
  }
  .addplayer {
    padding: 6px;
    font-size: 12px;
  }
  .detail {
    display: flex;
    gap: 12px;
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .chip {
    flex-direction: row;
    align-items: center;
    gap: 5px;
    padding: 4px 8px;
    border-radius: 8px;
    background: var(--panel-2);
    font-size: 12px;
    color: var(--text);
  }
  .chip.on {
    background: color-mix(in srgb, var(--accent) 16%, var(--panel-2));
  }
  .danger {
    align-self: flex-start;
    padding: 4px 9px;
    font-size: 11px;
    color: var(--program);
  }
  .hint {
    margin: 0;
    font-size: 12px;
    color: var(--muted);
  }
</style>
