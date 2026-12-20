// The keyboard shortcuts of Brightdesk To Do. They follow the keys people already know from similar programs.
((root, factory) => {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else {
    root.BrightdeskTodoShortcuts = api;
    root.BrightdeskShortcuts.begin({
      name: 'Brightdesk To Do',
      groups: api.groups,
      window: { work: '#todo-wrap', say: words => root.BrightdeskFrame.showMessage(words) }
    });
  }
})(typeof window === 'undefined' ? globalThis : window, () => {
  'use strict';

  const onCard = event => event.target.matches?.('.todo-task-card') === true;
  function star() {
    const id = document.activeElement?.closest('.todo-task-card')?.dataset.taskId || document.querySelector('.todo-task-card.is-chosen')?.dataset.taskId;
    const task = todoTasks().find(item => item.id === id);
    if (!task) return BrightdeskFrame.showMessage('Choose a task first');
    replaceTodoTask(id, { important: !task.important });
    document.querySelector(`.todo-task-card[data-task-id="${CSS.escape(id)}"]`)?.focus();
  }
  const parts = () => BrightdeskProductWindow.parts();
  function step(by) {
    const cards = [...document.querySelectorAll('.todo-task-card')].filter(card => card.getClientRects().length);
    cards[cards.indexOf(document.activeElement) + by]?.focus();
  }

  const groups = [
    {
      name: 'Tasks',
      entries: [
        { keys: 'Mod+N', does: 'Add a task', builtIn: true },
        { keys: 'Mod+D', does: 'Mark as done or not done', builtIn: true },
        { keys: 'Mod+T', does: 'Add to My Day or take it out', builtIn: true },
        { keys: 'Mod+Shift+I', does: 'Mark as important or not', run: star },
        { keys: 'Mod+Shift+A', does: 'Choose every task on show, or none', run: () => parts().chooseAll() },
        { keys: 'Mod+Shift+K', does: 'Categories', run: () => parts().openCategories() },
        { keys: 'ArrowDown', does: 'Next task', run: () => step(1), when: onCard },
        { keys: 'ArrowUp', does: 'Previous task', run: () => step(-1), when: onCard },
        { keys: 'Enter', does: 'Open the details of this task', builtIn: true }
      ]
    },
    {
      name: 'Lists and view',
      entries: [
        { keys: 'Mod+L', does: 'New list', builtIn: true },
        { keys: 'Mod+Shift+G', does: 'New group', press: 'New group' },
        { keys: 'Mod+Shift+M', does: 'Suggestions for My Day', press: 'Suggestions' },
        { keys: 'Mod+Shift+S', does: 'Sort these tasks', run: () => parts().openSort() },
        { keys: 'Mod+Shift+B', does: 'Background of this list', run: () => parts().openLooks() },
        { keys: 'Mod+F', does: 'Search', builtIn: true },
        { keys: 'Mod+1', does: 'Make the side list narrow or wide', builtIn: true },
        { keys: 'Mod+Shift+E', does: 'Email tasks', press: 'Email tasks' }
      ]
    }
  ];
  return Object.freeze({ groups });
});
