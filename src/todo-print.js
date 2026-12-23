// What Brightdesk To Do can print: the tasks on show, every task under its list, or the task that is open.
((root, factory) => {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BrightdeskTodoPrint = api;
})(typeof window === 'undefined' ? globalThis : window, () => {
  'use strict';

  // `line(task)` is the task in one line, with a drawn box. `opened()` is the task in the side pane, or null.
  function create({ make, title, shown, all, lists, opened, line }) {
    let scope = null;

    function scopes() {
      return [
        { id: 'shown', caption: 'Print what is on show' },
        {
          id: 'all',
          caption: 'Print everything',
          note: 'Also what is hidden or finished'
        },
        ...(opened() ? [{ id: 'task', caption: 'Print the open task', drawing: 'onePage' }] : [])
      ];
    }

    const paragraph = task =>
      make('p', {
        text: [line(task), ...(task.steps || []).map(step => `     ${step.done ? '☑' : '☐'} ${step.text}`), task.notes].filter(Boolean).join('\n')
      });

    function printed() {
      const task = opened();
      if (scope === 'task' && task) return [make('h1', { text: task.title }), paragraph(task)];
      if (scope !== 'all') return [make('h1', { text: title() }), ...shown().map(paragraph)];
      const known = new Set(lists().map(list => list.id));
      const groups = [
        ['Tasks', all().filter(item => !known.has(item.listId))],
        ...lists().map(list => [list.name, all().filter(item => item.listId === list.id)])
      ].filter(([, tasks]) => tasks.length);
      return [make('h1', { text: 'To Do' }), ...groups.flatMap(([name, tasks]) => [make('h2', { text: name }), ...tasks.map(paragraph)])];
    }

    return Object.freeze({ scopes, choose: id => (scope = id), printed });
  }

  return Object.freeze({ create });
});
