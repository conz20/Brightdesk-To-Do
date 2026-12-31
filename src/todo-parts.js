// Choosing several tasks, order, icons and copies of lists, categories, backgrounds, the taskbar number and snoozing.
window.BrightdeskTodoParts = (() => {
  'use strict';

  const { make, icon, menu, dialog, showMessage } = window.BrightdeskFrame;
  const extras = window.BrightdeskTodoExtras;
  const $ = id => document.getElementById(id);
  const today = () => new Date().toLocaleDateString('en-CA');
  const many = count => `${count} ${count === 1 ? 'task' : 'tasks'}`;

  function create({ lists, openTask, pane }) {
    const chosen = new Set();
    let last = '';
    const doc = () => activeDoc();
    const categories = () => extras.categoriesOf(doc().categories);
    const viewName = () => $('todo-view-title').textContent;
    function keep(change) {
      try {
        Object.assign(doc(), change());
      } catch (error) {
        return error.message;
      }
      saveTodoTasks();
      renderTodoWorkspace();
      return undefined;
    }
    const tell = problem => problem && showMessage(problem);
    const button = (caption, drawing, action, className = '') => {
      const part = make('button', { type: 'button', className }, [...(drawing ? [icon(drawing, 16)] : []), caption]);
      part.addEventListener('click', () => action(part));
      return part;
    };

    /* ---------- several tasks ---------- */
    const bar = make('div', { className: 'todo-chosen', hidden: true });
    bar.setAttribute('role', 'group');
    bar.setAttribute('aria-label', 'Chosen tasks');
    const cards = () => [...document.querySelectorAll('.todo-task-card')];
    function change(patch) {
      const ids = [...chosen];
      const problem = keep(() => ({
        tasks: extras.updateMany(todoTasks(), ids, patch)
      }));
      tell(problem);
    }
    function drawBar() {
      bar.hidden = !chosen.size;
      if (bar.hidden) return;
      const own = todoTasks().filter(task => chosen.has(task.id));
      const count = make('b', { text: `${many(chosen.size)} chosen` });
      count.setAttribute('role', 'status');
      const isDone = own.every(task => task.completed);
      const isDay = own.every(task => task.myDay);
      const isImportant = own.every(task => task.important);
      const due = make('input', { type: 'date' });
      due.setAttribute('aria-label', 'Due date for the chosen tasks');
      due.addEventListener('change', () => due.value && change({ dueDate: due.value }));
      bar.replaceChildren(
        count,
        button(isDone ? 'Not done' : 'Done', 'check', () => change({ completed: !isDone })),
        button(isDay ? 'Out of My Day' : 'My Day', 'sun', () => change({ myDay: !isDay })),
        button(isImportant ? 'Not important' : 'Important', 'star', () => change({ important: !isImportant })),
        make('label', {}, ['Due', due]),
        button('Move to…', 'list', self =>
          menu(self, 'Move to a list', [
            { caption: 'Tasks', pick: () => change({ listId: null }) },
            ...lists().map(list => ({
              caption: list.name,
              pick: () => change({ listId: list.id })
            }))
          ])
        ),
        button('Category…', 'palette', self =>
          menu(
            self,
            'Category',
            categories().map(item => {
              const isOn = own.every(task => task.categories?.includes(item.id));
              return {
                caption: item.name,
                current: isOn,
                pick: () => change(isOn ? { removeCategory: item.id } : { addCategory: item.id })
              };
            })
          )
        ),
        button('Delete', 'trash', () => {
          if (!window.confirm(`Delete ${many(chosen.size)}?`)) return;
          tell(
            keep(() => ({
              tasks: extras.deleteMany(todoTasks(), [...chosen])
            }))
          );
        }),
        button('Choose none', 'close', () => {
          chosen.clear();
          drawChosen();
        })
      );
    }
    function drawChosen() {
      for (const card of cards()) {
        card.classList.toggle('is-marked', chosen.has(card.dataset.taskId));
        card.setAttribute('aria-selected', String(chosen.has(card.dataset.taskId)));
      }
      drawBar();
    }
    // Ctrl and a click choose one more, Shift and a click everything in between. Returns whether the click was for that.
    function choose(event, id) {
      if (!event.ctrlKey && !event.metaKey && !event.shiftKey) {
        if (!chosen.size) return false;
        chosen.clear();
        drawChosen();
        return false;
      }
      event.preventDefault();
      const order = cards().map(card => card.dataset.taskId);
      if (event.shiftKey && order.includes(last)) {
        const [from, to] = [order.indexOf(last), order.indexOf(id)].sort((one, two) => one - two);
        order.slice(from, to + 1).forEach(item => chosen.add(item));
      } else {
        if (!chosen.delete(id)) chosen.add(id);
        last = id;
      }
      pane().hide();
      drawChosen();
      return true;
    }
    function chooseAll() {
      const order = cards().map(card => card.dataset.taskId);
      const isAll = order.length > 0 && chosen.size === order.length;
      chosen.clear();
      if (!isAll) order.forEach(id => chosen.add(id));
      drawChosen();
    }

    /* ---------- order ---------- */
    const sortNow = () => doc().sorts?.[state.todoView];
    const setSort = sort => {
      const sorts = { ...doc().sorts };
      if (sort) sorts[state.todoView] = sort;
      else delete sorts[state.todoView];
      tell(keep(() => ({ sorts })));
    };
    function openSort(part) {
      const now = sortNow() || { by: 'due' };
      menu(part, 'Order of the tasks', [
        ...extras.SORTS.map(([by, caption]) => ({
          caption,
          current: now.by === by,
          pick: () => setSort(by === 'due' ? null : { by })
        })),
        {
          caption: 'The other way round',
          current: now.isDown === true,
          pick: () => setSort({ by: now.by, isDown: !now.isDown })
        }
      ]);
    }

    /* ---------- backgrounds ---------- */
    // A large photo is made smaller, so it does not fill the computer or slow the window down.
    async function shrink(file) {
      let picture;
      try {
        picture = await createImageBitmap(file);
      } catch {
        throw new Error('This file is not a picture that To Do can show.');
      }
      const part = Math.min(1, 2200 / Math.max(picture.width, picture.height));
      const canvas = new OffscreenCanvas(Math.max(1, Math.round(picture.width * part)), Math.max(1, Math.round(picture.height * part)));
      canvas.getContext('2d').drawImage(picture, 0, 0, canvas.width, canvas.height);
      picture.close();
      const blob = await canvas.convertToBlob({
        type: 'image/jpeg',
        quality: 0.86
      });
      return new File([blob], file.name, { type: 'image/jpeg' });
    }
    const asAddress = file =>
      new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      });
    const addresses = new Map();
    let drawn = '';
    async function showLook() {
      const content = document.querySelector('.todo-content');
      const look = doc().looks?.[state.todoView];
      const key = look ? `${look.kind} ${look.id}` : '';
      if (drawn === key) return;
      drawn = key;
      const colour = look?.kind === 'colour' ? extras.LOOKS.find(([id]) => id === look.id)?.[2] : '';
      content.classList.toggle('has-colour', Boolean(colour));
      content.style.setProperty('--look', colour || 'transparent');
      let address = '';
      if (look?.kind === 'photo') {
        try {
          if (!addresses.has(look.id)) {
            const file = await window.BrightdeskTodoFiles.read(look.id);
            if (file) addresses.set(look.id, await asAddress(file));
          }
          address = addresses.get(look.id) || '';
        } catch (error) {
          console.warn('The background could not be read.', error);
        }
        if (drawn !== key) return;
      }
      content.classList.toggle('has-photo', Boolean(address));
      content.style.setProperty('--photo', address ? `url("${address}")` : 'none');
    }
    function openLooks() {
      const now = doc().looks?.[state.todoView];
      const view = state.todoView;
      const set = look => tell(keep(() => ({ looks: extras.setLook(doc().looks, view, look) })));
      const file = make('input', { type: 'file', accept: 'image/*' });
      file.setAttribute('aria-label', 'A photo of your own');
      const problem = make('p', { className: 'bd-problem' });
      problem.setAttribute('role', 'alert');
      file.addEventListener('change', async () => {
        const [photo] = file.files;
        if (!photo) return;
        problem.textContent = '';
        try {
          const { id } = await window.BrightdeskTodoFiles.keep(await shrink(photo));
          set({ kind: 'photo', id });
          box.close();
        } catch (error) {
          problem.textContent = error.message;
        }
      });
      const tiles = extras.LOOKS.map(([id, name, colour]) => {
        const tile = button(
          name,
          '',
          () => {
            set(id === 'garden' ? null : { kind: 'colour', id });
            tiles.forEach(other => other.setAttribute('aria-pressed', String(other === tile)));
          },
          `todo-look${colour ? '' : ' is-garden'}`
        );
        if (colour) tile.style.setProperty('--look', colour);
        tile.setAttribute('aria-pressed', String(now ? now.id === id : id === 'garden'));
        return tile;
      });
      const box = dialog({
        title: `Background of ${viewName()}`,
        content: [
          make('div', { className: 'todo-looks' }, tiles),
          make('label', { className: 'todo-photo' }, ['A photo of your own', file]),
          make('small', {
            text: 'The photo stays on this device. Every list and view can have its own background.'
          }),
          problem
        ]
      });
    }

    /* ---------- lists ---------- */
    function chooseIcon(list) {
      const tiles = extras.ICONS.map(([name, caption]) => {
        const tile = make('button', { type: 'button', className: 'todo-icon-choice', title: caption }, [icon(name, 22)]);
        tile.setAttribute('aria-label', caption);
        tile.setAttribute('aria-pressed', String((list.icon || 'list') === name));
        tile.addEventListener('click', () => {
          tell(keep(() => ({ lists: extras.setListIcon(lists(), list.id, name) })));
          box.close();
        });
        return tile;
      });
      const box = dialog({
        title: `Icon for ${list.name}`,
        content: [make('div', { className: 'todo-icon-choices' }, tiles)]
      });
    }
    function copyList(list) {
      const problem = keep(() => {
        const after = extras.duplicateList(lists(), todoTasks(), list.id);
        state.todoView = `list:${after.id}`;
        return { lists: after.lists, tasks: after.tasks };
      });
      if (problem) tell(problem);
      else showMessage(`${list.name} was copied`);
    }

    /* ---------- categories ---------- */
    const pill = item =>
      make('span', {
        className: `todo-category is-${item.colour}`,
        text: item.name
      });
    function fillCategories(place, task) {
      const chips = categories().map(item => {
        const isOn = task.categories?.includes(item.id) === true;
        const part = make('button', {
          type: 'button',
          className: `todo-category is-${item.colour}`,
          text: item.name
        });
        part.setAttribute('aria-pressed', String(isOn));
        part.addEventListener('click', () => {
          tell(
            keep(() => ({
              tasks: extras.updateMany(todoTasks(), [task.id], isOn ? { removeCategory: item.id } : { addCategory: item.id })
            }))
          );
          [...place.querySelectorAll('button')].find(other => other.textContent === item.name)?.focus();
        });
        return part;
      });
      place.replaceChildren(
        make('span', { className: 'todo-caption', text: 'Categories' }),
        make('div', {}, [...chips, button('Change the categories…', '', openCategories, 'todo-link')])
      );
    }
    function openCategories() {
      const rows = make('div', { className: 'todo-category-rows' });
      const problem = make('p', { className: 'bd-problem' });
      problem.setAttribute('role', 'alert');
      const attempt = action => {
        problem.textContent = keep(action) || '';
        redraw();
      };
      const colourBox = (value, use) => {
        const part = make('button', {
          type: 'button',
          className: `todo-dot is-${value}`,
          title: 'Choose the colour'
        });
        part.setAttribute('aria-label', `Colour: ${value}`);
        part.addEventListener('click', () =>
          menu(
            part,
            'Colour',
            extras.COLOURS.map(colour => ({
              caption: colour[0].toUpperCase() + colour.slice(1),
              current: colour === value,
              pick: () => use(colour)
            }))
          )
        );
        return part;
      };
      let colour = 'teal';
      function redraw() {
        const name = make('input', {
          type: 'text',
          maxLength: 40,
          placeholder: 'New category'
        });
        name.setAttribute('aria-label', 'Name of the new category');
        const add = () =>
          name.value.trim() &&
          attempt(() => ({
            categories: extras.addCategory(categories(), {
              name: name.value,
              colour
            })
          }));
        name.addEventListener('keydown', event => {
          if (event.key !== 'Enter') return;
          event.preventDefault();
          add();
        });
        rows.replaceChildren(
          ...categories().map(item => {
            const box = make('input', {
              type: 'text',
              value: item.name,
              maxLength: 40
            });
            box.setAttribute('aria-label', `Name of ${item.name}`);
            box.addEventListener('change', () =>
              attempt(() => ({
                categories: extras.changeCategory(categories(), item.id, {
                  name: box.value
                })
              }))
            );
            const remove = make(
              'button',
              {
                type: 'button',
                className: 'todo-cross',
                title: 'Delete this category'
              },
              [icon('trash', 15)]
            );
            remove.setAttribute('aria-label', `Delete ${item.name}`);
            remove.addEventListener('click', () => {
              if (window.confirm(`Delete the category ${item.name}? Its tasks stay.`)) attempt(() => extras.deleteCategory(categories(), todoTasks(), item.id));
            });
            return make('div', {}, [
              colourBox(item.colour, next =>
                attempt(() => ({
                  categories: extras.changeCategory(categories(), item.id, {
                    colour: next
                  })
                }))
              ),
              box,
              remove
            ]);
          }),
          make('div', {}, [
            colourBox(colour, next => {
              colour = next;
              redraw();
            }),
            name,
            button('Add', '', add)
          ])
        );
      }
      redraw();
      dialog({
        title: 'Categories',
        content: [
          rows,
          problem,
          make('small', {
            text: 'Click a category on a task to see every task that has it.'
          })
        ]
      });
    }
    // The categories of a task on its card. A click looks for the others.
    function arrangeCard(card, task) {
      const own = categories().filter(item => task.categories?.includes(item.id));
      if (own.length) {
        const row = make(
          'div',
          { className: 'todo-categories' },
          own.map(item => {
            const part = pill(item);
            part.title = `Show every task with ${item.name}`;
            part.addEventListener('click', event => {
              event.stopPropagation();
              state.todoQuery = item.name;
              state.todoView = 'tasks';
              renderTodoWorkspace();
            });
            return part;
          })
        );
        card.querySelector('.todo-task-text').append(row);
      }
      card.setAttribute('aria-selected', String(chosen.has(task.id)));
      card.classList.toggle('is-marked', chosen.has(task.id));
    }

    /* ---------- the number on the taskbar ---------- */
    let shown = -1;
    // Windows wants a picture. Sixteen dots are enough for it, 32 keep it sharp on fine screens.
    function drawNumber(count) {
      const canvas = make('canvas', { width: 32, height: 32 });
      const pen = canvas.getContext('2d');
      pen.fillStyle = '#c4314b';
      pen.beginPath();
      pen.arc(16, 16, 16, 0, Math.PI * 2);
      pen.fill();
      pen.fillStyle = '#ffffff';
      pen.font = `700 ${count > 9 ? 18 : 22}px "Segoe UI", Inter, sans-serif`;
      pen.textAlign = 'center';
      pen.textBaseline = 'middle';
      pen.fillText(count > 99 ? '99' : String(count), 16, 17.5);
      return canvas.toDataURL('image/png');
    }
    function showCount() {
      const count = extras.countFor(todoTasks(), doc().count, today());
      if (count === shown) return;
      shown = count;
      window.brightdesk.showTaskCount(count, count ? drawNumber(count) : '').catch(error => console.warn('The number of tasks could not be shown.', error));
    }
    const openCount = part =>
      menu(
        part,
        'Number on the taskbar icon',
        extras.COUNTS.map(([id, caption]) => ({
          caption,
          current: (doc().count || 'due') === id,
          pick: () => tell(keep(() => ({ count: id })))
        }))
      );

    /* ---------- the row above the tasks ---------- */
    const tools = make('div', { className: 'todo-tools' });
    function drawTools() {
      const now = sortNow();
      const caption = now ? extras.SORTS.find(([by]) => by === now.by)[1] : 'Sort';
      tools.replaceChildren(
        button(`${caption}${now?.isDown ? ', other way round' : ''}`, 'sort', openSort),
        button('Choose all', 'check', chooseAll),
        button('Background', 'picture', openLooks),
        button('Taskbar number', 'count', openCount)
      );
    }

    /* ---------- later ---------- */
    function snoozeButton(answer) {
      return button('Snooze…', 'bell', part =>
        menu(part, 'Remind me again', [
          ...extras.snoozeTimes(new Date()).map(({ caption, at }) => ({
            caption,
            pick: () => answer({ remindAt: at })
          })),
          {
            caption: 'Choose a time…',
            pick: () => {
              const box = make('input', {
                type: 'datetime-local',
                value: extras.snoozeTimes(new Date())[1].at
              });
              box.setAttribute('aria-label', 'Time of the reminder');
              dialog({
                title: 'Remind me again',
                content: [make('label', {}, ['Date and time', box])],
                action: 'Save',
                onAction: () => {
                  if (!box.value || new Date(box.value) <= new Date()) return 'Choose a time that is still to come.';
                  answer({ remindAt: box.value.slice(0, 16) });
                  return undefined;
                }
              });
            }
          }
        ])
      );
    }

    return Object.freeze({
      bar,
      tools,
      chosen,
      choose,
      chooseAll,
      chooseIcon,
      copyList,
      categories,
      fillCategories,
      openCategories,
      openLooks,
      openSort: () => openSort(tools.querySelector('button')),
      arrangeCard,
      snoozeButton,
      stepToTask(taskId, stepId) {
        tell(
          keep(() => ({
            tasks: extras.stepToTask(todoTasks(), taskId, stepId)
          }))
        );
      },
      openTask,
      arrange() {
        const here = new Set(cards().map(card => card.dataset.taskId));
        for (const id of chosen) if (!here.has(id)) chosen.delete(id);
        drawTools();
        drawBar();
        showCount();
        void showLook();
      }
    });
  }

  return Object.freeze({ create });
})();
