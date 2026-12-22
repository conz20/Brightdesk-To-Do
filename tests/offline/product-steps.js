"use strict";

// Brightdesk To Do's own steps for the shared offline acceptance recorder (./network-recorder.js).
// Each step is page code run inside the To Do window, in its own block so that the helpers it
// declares do not clash with the next step's.

module.exports = {
  // Where To Do keeps tasks on this device.
  storageKey: "brightdesk-docs-v3",
  // The task search box is there once To Do has drawn its task list.
  editorId: "todo-search",
  // To Do opens straight onto My Day, ready for tasks, so there is nothing to make first. Wait for
  // the Add a task form to be ready.
  startNewWork: `{
    const formBy = Date.now() + 20000;
    while (!document.getElementById('todo-create-form') && Date.now() < formBy) await wait(200);
    if (!document.getElementById('todo-create-form')) throw new Error('The Add a task form is missing.');
  }`,
  // Adds a task whose title is the words, through the Add a task form, as a person would.
  typeWords: (words) => `{
    const formBy = Date.now() + 20000;
    while (!document.getElementById('todo-new-title') && Date.now() < formBy) await wait(200);
    const title = document.getElementById('todo-new-title');
    if (!title) throw new Error('The Add a task box is missing.');
    title.value = ${JSON.stringify(words)};
    title.dispatchEvent(new Event('input', { bubbles: true }));
    document.getElementById('todo-create-form').requestSubmit();
    await wait(400);
    const status = (document.getElementById('todo-status')?.textContent || '').trim();
    const added = [...document.querySelectorAll('.todo-task-card')].some(card => (card.textContent || '').includes(${JSON.stringify(words)}));
    if (!added) throw new Error('The task was not added' + (status ? ': ' + status : '.'));
  }`,
  // Searches the tasks and returns how many task cards on show contain the words.
  search: (word) => `
    const search = document.getElementById('todo-search');
    search.value = ${JSON.stringify(word)};
    search.dispatchEvent(new Event('input', { bubbles: true }));
    await wait(800);
    return [...document.querySelectorAll('.todo-task-card')].filter(card => (card.textContent || '').includes(${JSON.stringify(word)})).length;`,
};
