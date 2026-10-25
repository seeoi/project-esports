<script lang="ts">
  import { closeMenu, menu } from '../lib/menu.svelte.js';

  /** Keep it on screen, even when the click was near an edge. */
  const W = 210;
  const place = $derived({
    left: Math.min(menu.x, window.innerWidth - W - 8),
    top: Math.min(menu.y, window.innerHeight - (menu.items.length * 30 + 16)),
  });
</script>

{#if menu.open}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="scrim" oncontextmenu={(e) => (e.preventDefault(), closeMenu())} onpointerdown={closeMenu}>
    <div class="menu" role="menu" style:left="{place.left}px" style:top="{place.top}px" style:width="{W}px">
      {#each menu.items as item, i (i)}
        {#if item.separator}
          <span class="sep"></span>
        {:else}
          <button
            class:danger={item.danger}
            disabled={item.disabled}
            onclick={() => {
              closeMenu();
              item.run?.();
            }}
          >
            <span class="ico">{item.icon ?? ''}</span>
            {item.name}
          </button>
        {/if}
      {/each}
    </div>
  </div>
{/if}

<style>
  .scrim {
    position: fixed;
    inset: 0;
    z-index: 60;
  }
  .menu {
    position: absolute;
    display: flex;
    flex-direction: column;
    gap: 1px;
    padding: 5px;
    background: var(--panel);
    border: 1px solid var(--line-2);
    border-radius: 9px;
    box-shadow: 0 14px 40px rgb(0 0 0 / 0.55);
  }
  button {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 5px 8px;
    border-color: transparent;
    background: none;
    text-align: left;
    font-size: 12px;
  }
  button:hover:not(:disabled) {
    background: var(--panel-2);
  }
  button.danger {
    color: var(--program);
  }
  .ico {
    width: 14px;
    text-align: center;
    color: var(--muted);
  }
  .sep {
    height: 1px;
    margin: 3px 2px;
    background: var(--line);
  }
</style>
