// Ready-made lists with tasks, steps and dates. Dates are counted from the day the list is made.
((root, factory) => {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BrightdeskTodoTemplates = api;
})(typeof window === 'undefined' ? globalThis : window, () => {
  'use strict';

  // A task is [title, days from today or null, more]. More can hold steps, notes, repeat and important.
  const LISTS = [
    {
      id: 'groceries',
      name: 'Groceries',
      group: 'Home',
      about: 'A shopping list for a normal week, in the order of the shop. Tick things off as you go.',
      inside: ['Ten things most homes need', 'Amounts in the steps', 'Comes back as often as you like'],
      words: 'shopping food supermarket',
      tasks: [
        [
          'Fruit and vegetables',
          null,
          {
            steps: ['Bananas', 'Apples', 'Tomatoes', 'Onions', 'Salad'],
            important: true
          }
        ],
        ['Bread', null],
        ['Milk and yoghurt', null, { steps: ['2 litres of milk', 'Plain yoghurt'] }],
        ['Eggs', null, { notes: 'One dozen' }],
        ['Cheese', null],
        ['Pasta and rice', null],
        ['Something for the freezer', null, { steps: ['Peas', 'Fish'] }],
        ['Coffee and tea', null],
        ['Cleaning', null, { steps: ['Washing-up liquid', 'Bin bags'] }],
        ['A treat for Friday', null]
      ]
    },
    {
      id: 'packing',
      name: 'Packing for a trip',
      group: 'Travel',
      about: 'Everything for your suitcase and the last things to do before you lock the door.',
      inside: ['Papers, clothes, bathroom and chargers', 'What to do the day before', 'What to check when you leave'],
      words: 'holiday suitcase vacation luggage',
      tasks: [
        [
          'Papers and money',
          5,
          {
            steps: ['Passport', 'Tickets', 'Bank card', 'Insurance'],
            important: true
          }
        ],
        [
          'Clothes',
          6,
          {
            steps: ['Five shirts', 'Two pairs of trousers', 'Socks and underwear', 'Something warm', 'Rain jacket']
          }
        ],
        ['Bathroom bag', 6, { steps: ['Toothbrush', 'Sunscreen', 'Medicine'] }],
        ['Phone, charger and adapter', 6],
        ['Something to read', 6],
        ['Ask a neighbour to water the plants', 3],
        ['Empty the fridge', 6],
        [
          'Before you lock the door',
          7,
          {
            steps: ['Windows closed', 'Heating down', 'Rubbish out', 'Keys'],
            important: true
          }
        ]
      ]
    },
    {
      id: 'housework',
      name: 'Housework',
      group: 'Home',
      about: 'Small jobs that come back by themselves every day, week or month, so the house stays nice.',
      inside: ['Daily, weekly and monthly jobs', 'Every job returns when it is done', 'Steps for the bigger ones'],
      words: 'cleaning chores weekly',
      tasks: [
        ['Make the bed', 0, { repeat: 'daily' }],
        ['Clear the kitchen', 0, { repeat: 'daily' }],
        ['Vacuum the floors', 2, { repeat: 'weekly' }],
        [
          'Clean the bathroom',
          3,
          {
            repeat: 'weekly',
            steps: ['Basin and mirror', 'Shower', 'Toilet', 'Floor']
          }
        ],
        ['Wash the sheets', 5, { repeat: 'weekly' }],
        ['Take out the bins', 1, { repeat: 'weekly', important: true }],
        ['Clean the fridge', 12, { repeat: 'monthly' }],
        ['Wash the windows', 20, { repeat: 'monthly' }]
      ]
    },
    {
      id: 'moving',
      name: 'Moving house',
      group: 'Home',
      about: 'A month of small steps, so moving day is calm and nothing is forgotten.',
      inside: ['What to do a month, a week and a day before', 'Who needs your new address', 'The first evening'],
      words: 'relocation boxes address',
      tasks: [
        ['Book a van or a moving company', 2, { important: true }],
        ['Give away what you do not need', 8],
        [
          'Tell people your new address',
          12,
          {
            steps: ['Bank', 'Work', 'Doctor', 'Electricity and internet', 'Family and friends']
          }
        ],
        ['Collect boxes and tape', 14],
        ['Pack one room at a time', 22, { steps: ['Books', 'Kitchen', 'Clothes', 'Bathroom'] }],
        ['Pack a bag for the first night', 27],
        [
          'Moving day',
          28,
          {
            important: true,
            steps: ['Read the meters', 'Check every cupboard', 'Hand over the keys']
          }
        ],
        ['Unpack the kitchen first', 29]
      ]
    },
    {
      id: 'party',
      name: 'Birthday party',
      group: 'Events',
      about: 'Plan a party at home in three weeks, from the guest list to the last candle.',
      inside: ['Guests, food, music and cake', 'What to do on the day', 'Thank you notes afterwards'],
      words: 'celebration guests event',
      tasks: [
        ['Choose a day and write the guest list', 1, { important: true }],
        ['Send the invitations', 3],
        [
          'Plan the food and drinks',
          10,
          {
            steps: ['Ask about allergies', 'Something for children', 'Enough ice']
          }
        ],
        ['Order or bake the cake', 16],
        ['Make a playlist', 17],
        ['Buy candles and decorations', 18, { steps: ['Candles', 'Balloons', 'Napkins'] }],
        [
          'The party',
          21,
          {
            important: true,
            steps: ['Set the table', 'Cool the drinks', 'Charge the camera']
          }
        ],
        ['Say thank you', 23]
      ]
    },
    {
      id: 'study',
      name: 'Study for an exam',
      group: 'School',
      about: 'Two weeks of steady work instead of one long night. Short tasks, with time to rest.',
      inside: ['One topic at a time', 'Old exams to practise with', 'What to take on the day'],
      words: 'school university test learning',
      tasks: [
        ['Write down every topic', 0, { important: true }],
        ['Read and sum up topic 1', 2],
        ['Read and sum up topic 2', 4],
        ['Read and sum up topic 3', 6],
        [
          'Do an old exam',
          8,
          {
            steps: ['Set a timer', 'Mark your answers', 'Write down what was hard']
          }
        ],
        ['Go over what was hard', 10],
        ['Explain it all to somebody', 12],
        ['The evening before', 13, { steps: ['Pack your bag', 'Set two alarms', 'Go to bed early'] }]
      ]
    },
    {
      id: 'workday',
      name: 'Work day',
      group: 'Work',
      about: 'A calm order for a busy day: the important thing first, messages at fixed times, and a tidy end.',
      inside: ['Three things that matter today', 'Fixed times for messages', 'Comes back every working day'],
      words: 'office daily routine productivity',
      tasks: [
        ['Choose three things that matter today', 0, { repeat: 'weekdays', important: true }],
        ['The most important one, without interruptions', 0, { repeat: 'weekdays', important: true }],
        [
          'Answer messages',
          0,
          {
            repeat: 'weekdays',
            notes: 'Once before lunch and once before going home'
          }
        ],
        ['Lunch, away from the desk', 0, { repeat: 'weekdays' }],
        ['Return calls', 0, { repeat: 'weekdays' }],
        ['Plan tomorrow and clear the desk', 0, { repeat: 'weekdays' }]
      ]
    },
    {
      id: 'new-job',
      name: 'First week in a new job',
      group: 'Work',
      about: 'Start well: who to meet, what to ask and what to have ready on your first day.',
      inside: ['Before you start', 'The first day and the first week', 'Questions to ask'],
      words: 'onboarding start career',
      tasks: [
        ['Plan the way to work', 1],
        [
          'Get your papers ready',
          2,
          {
            steps: ['Contract', 'Bank details', 'Tax number', 'Photo ID'],
            important: true
          }
        ],
        [
          'First day',
          4,
          {
            important: true,
            steps: ['Arrive ten minutes early', 'Write down names', 'Find the kitchen']
          }
        ],
        ['Talk with your manager about the first month', 5],
        ['Have coffee with three people', 7],
        ['Learn the programs you need', 8],
        ['Write down what you have learned', 9]
      ]
    },
    {
      id: 'garden',
      name: 'Garden through the month',
      group: 'Home',
      about: 'Watering, weeding and planting, with the jobs that come back every week.',
      inside: ['Weekly jobs that return', 'Planting, step by step', 'Looking after the tools'],
      words: 'plants outdoor balcony',
      tasks: [
        ['Water the pots', 0, { repeat: 'weekly' }],
        ['Pull the weeds', 2, { repeat: 'weekly' }],
        ['Mow the lawn', 4, { repeat: 'weekly' }],
        ['Plant herbs', 6, { steps: ['Basil', 'Parsley', 'Mint in its own pot', 'Water well'] }],
        ['Feed the roses', 9, { repeat: 'monthly' }],
        ['Cut back the hedge', 14],
        ['Clean and oil the tools', 25, { repeat: 'monthly' }]
      ]
    },
    {
      id: 'goals',
      name: 'Goals for this year',
      group: 'Personal',
      about: 'Turn wishes into small steps. Pick what fits you and change the rest.',
      inside: ['Six goals with a first step each', 'Dates to look back', 'Room for your own'],
      words: 'resolutions habits new year',
      tasks: [
        [
          'Move more',
          7,
          {
            steps: ['Choose two fixed days', 'Find somebody to go with'],
            important: true
          }
        ],
        ['Read twelve books', 30, { steps: ['Make a list', 'Put a book next to the bed'] }],
        ['Save a little every month', 10, { repeat: 'monthly' }],
        ['Learn something new', 21, { steps: ['Choose a course', 'Set aside one evening a week'] }],
        ['See friends more often', 14, { repeat: 'monthly' }],
        ['Look back at how it is going', 90]
      ]
    }
  ];

  const items = Object.freeze(
    LISTS.map(({ id, name, group, about, inside, words }) => ({
      id,
      name,
      group,
      about,
      inside,
      words,
      pictures: 1
    }))
  );
  const find = id => {
    const found = LISTS.find(list => list.id === id);
    if (!found) throw new Error('This template was not found.');
    return found;
  };
  const source = id => {
    const { name, tasks } = find(id);
    return { name, tasks };
  };
  const dateOf = (from, now) => {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + from);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  };

  // Adds the list and its tasks. A list with the same name gets a number behind it.
  function build(service, lists, id, { now = new Date() } = {}) {
    const { name, tasks } = find(id);
    const taken = new Set(lists.map(list => list.name.toLocaleLowerCase()));
    let title = name;
    for (let number = 2; taken.has(title.toLocaleLowerCase()); number += 1) title = `${name} ${number}`;
    const next = service.addList(lists, title);
    const listId = next.at(-1).id;
    return {
      lists: next,
      listId,
      // Each task is a moment later than the one before it, so they keep their order.
      tasks: tasks.map(([task, from, { steps = [], notes = '', repeat = '', important = false } = {}], at) => {
        const options = { now: new Date(now.getTime() + at).toISOString() };
        const made = service.createTask(
          {
            title: task,
            notes,
            repeat,
            important,
            listId,
            dueDate: from === null ? null : dateOf(from, now)
          },
          options
        );
        return steps.reduce((whole, step) => service.addStep(whole, step, options), made);
      })
    };
  }

  return Object.freeze({ items, source, build });
});
