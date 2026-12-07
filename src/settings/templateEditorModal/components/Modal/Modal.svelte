<!-- svelte-ignore a11y-click-events-have-key-events -->
<script lang="ts">
  import Form from './Form.svelte';
  import Preview from './Preview.svelte';

  import type { TemplateEditorModalStore } from '../../store';
  import type { TemplateTab } from '../../types';

  export let store: TemplateEditorModalStore;
  export let onSave: () => void;
  export let onClose: () => void;
  export let showTips: (template: TemplateTab) => void;

  const { activeTab, isDirty, hasErrors } = store;
</script>

<div class="vertical-tabs-container tabs-container">
  <div class="vertical-tab-header tabs-container--left">
    <div class="vertical-tab-header-group">
      <div class="vertical-tab-header-group-title">Templates</div>
      <div class="vertical-tab-header-group-items">
        <div
          class:is-active={$activeTab == 'file-name'}
          on:click={() => activeTab.set('file-name')}
          class="vertical-tab-nav-item"
        >
          File name
        </div>
        <div
          class:is-active={$activeTab == 'file'}
          on:click={() => activeTab.set('file')}
          class="vertical-tab-nav-item"
        >
          File content
        </div>
        <div
          class:is-active={$activeTab == 'highlight'}
          on:click={() => activeTab.set('highlight')}
          class="vertical-tab-nav-item"
        >
          Highlight
        </div>
      </div>
    </div>
  </div>
  <div class="vertical-tab-content-container tabs-container--right">
    <div class="vertical-tab-content row-content">
      <div class="form">
        <Form editorStore={store} {showTips} />
      </div>
      <div class="preview">
        <Preview editorStore={store} />
      </div>
    </div>
    <div class="row-buttons">
      {#if $hasErrors}
        <span class="error">Template has a syntax error and cannot be compiled</span>
      {/if}
      <button
        on:click={onSave}
        class="mod-cta"
        class:error={$hasErrors}
        disabled={!$isDirty || $hasErrors}>Save</button
      >
      <button on:click={onClose}>Cancel</button>
    </div>
  </div>
</div>

<style>
  .tabs-container {
    flex-grow: inherit;
  }

  .tabs-container--left {
    max-width: 180px !important;
  }

  .tabs-container--right {
    display: flex;
    flex-direction: column;
  }

  .row-content {
    flex-grow: 1;
    display: flex;
    flex-direction: row;
  }

  .row-buttons {
    padding: 10px;
    display: flex;
    justify-content: right;
    align-items: center;
    gap: 10px;
    border-top: 1px solid var(--divider-color);
  }

  .row-buttons button[disabled] {
    opacity: 0.5;
  }

  .form {
    flex-grow: 1;
  }

  .preview {
    width: 350px;
    padding: 10px;
  }

  @media (max-width: 700px) {
    .tabs-container {
      flex-direction: column;
      height: 100%;
    }

    .tabs-container--left {
      max-width: none !important;
      width: 100%;
      flex-shrink: 0;
      border-right: none;
      border-bottom: 1px solid var(--divider-color);
      padding: 8px;
    }

    .tabs-container--left :global(.vertical-tab-header-group-title) {
      display: none;
    }

    .tabs-container--left :global(.vertical-tab-header-group-items) {
      display: flex;
      flex-direction: row;
      gap: 4px;
    }

    .tabs-container--left :global(.vertical-tab-nav-item) {
      flex: 1;
      text-align: center;
      padding: 8px 4px;
    }

    .tabs-container--right {
      flex: 1;
      min-height: 0;
    }

    .row-content {
      flex-direction: column;
      overflow-y: auto;
      padding: 8px;
    }

    .preview {
      width: 100%;
      padding: 10px 0;
    }

    .form :global(input[type='text']) {
      min-width: 0;
      width: 100%;
    }

    .row-buttons {
      padding: 10px 8px calc(10px + env(safe-area-inset-bottom));
    }
  }

  .mod-cta.error {
    background-color: var(--color-red);
  }

  span.error {
    color: var(--color-red);
    font-size: 0.8em;
  }
</style>
