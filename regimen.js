/*
  Your workout regimen (copied from Notion: "Workout Regimen").
  Edit this file to change exercises, sets or rep targets — the app picks it up automatically.

  rp(name, [reps per set...])   reverse-pyramid exercise, one rep target per set
  ss(name, sets, reps)          straight sets, same rep target every set
  Options: group (section heading), unit "sec" (timed, no weight box), bodyweight (weight is optional)
*/
(function () {
  const rp = (name, targets, extra = {}) => ({ name, sets: targets.length, targets, group: 'Reverse pyramid', ...extra });
  const ss = (name, sets, reps, extra = {}) => ({ name, sets, targets: Array(sets).fill(reps), group: 'Straight sets', ...extra });

  window.REGIMEN = {
    weightUnit: 'kg',
    days: [
      {
        id: 'push-a', name: 'Push A', number: 1, color: '#d6392f',
        exercises: [
          rp('Barbell Bench Press', ['6–8', '8–10', '10–12']),
          ss('Incline Bench Press', 3, '8–10'),
          ss('Pec Deck', 3, '12–15'),
          ss('Cable Fly', 3, '12–15'),
          ss('Rope Pushdown', 3, '10–12'),
          ss('Overhead Cable Extension', 3, '12'),
        ],
      },
      {
        id: 'pull-a', name: 'Pull A', number: 2, color: '#1f5fbf',
        exercises: [
          ss('Push-ups', 2, 'failure', { group: 'Bodyweight', bodyweight: true }),
          rp('Wide Grip Lat Pulldown', ['6–8', '8–10', '10–12']),
          ss('Close Grip Lat Pulldown', 3, '10'),
          ss('Seated Cable Row', 3, '10–12'),
          ss('Straight Arm Pulldown', 3, '15'),
          ss('Face Pull', 3, '15'),
          ss('Barbell Curl', 3, '8–10'),
          ss('Hammer Curl', 3, '12'),
        ],
      },
      {
        id: 'shoulders', name: 'Shoulders', number: 3, color: '#c96a00',
        exercises: [
          rp('Shoulder Press Machine', ['6–8', '8–10']),
          ss('Dumbbell Lateral Raise', 4, '15'),
          ss('Cable Lateral Raise', 3, '15'),
          ss('Rear Delt Fly', 3, '15'),
          ss('Shrugs', 4, '15'),
          ss('Cable Crunch', 3, '15', { group: 'Core' }),
          ss('Hanging Leg Raise', 3, '15', { group: 'Core' }),
          ss('Plank', 3, '60', { group: 'Core', unit: 'sec' }),
        ],
      },
      {
        id: 'push-b', name: 'Push B', number: 4, color: '#7a3fb0',
        exercises: [
          rp('Incline Bench Press', ['6–8', '8–10', '10–12']),
          ss('Flat Dumbbell Press', 3, '10'),
          ss('High-to-Low Cable Fly', 3, '12'),
          ss('Dumbbell Shoulder Press', 3, '10'),
          ss('Close Grip Bench Press', 3, '8'),
          ss('Rope Pushdown', 3, '12'),
        ],
      },
      {
        id: 'pull-b', name: 'Pull B', number: 5, color: '#1e8e4e',
        exercises: [
          rp('One-arm Dumbbell Row', ['6–8', '8–10', '10–12']),
          ss('Seated Cable Row', 4, '10'),
          ss('Lat Pulldown', 3, '10'),
          ss('Face Pull', 3, '15'),
          ss('Incline Dumbbell Curl', 3, '10'),
          ss('Cable Curl', 3, '12'),
          ss('Hammer Curl', 2, '15'),
        ],
      },
      {
        id: 'legs', name: 'Legs', number: 6, color: '#7b5230',
        exercises: [
          rp('Barbell Squat', ['6–8', '8–10', '10–12']),
          ss('Leg Extension', 3, '15'),
          ss('Leg Curl', 4, '12'),
          ss('Romanian Deadlift', 3, '8–10'),
          ss('Walking Lunges', 3, '12 each leg'),
          ss('Standing Calf Raises', 5, '20'),
          ss('Bodyweight Squats', 2, 'failure', { bodyweight: true }),
        ],
      },
      // Free-form day: no fixed list, you add whatever you did.
      { id: 'custom', name: 'Custom', color: '#4b5b6e', custom: true, exercises: [] },
    ],

    /*
      Starting habits (editable inside the app: Habits tab, "Add or edit habits").
      kind: 'number' or 'check'.  mode: 'atleast' | 'atmost' | 'track' (track = just record, target is a reference line).
    */
    habits: [
      { id: 'protein', name: 'Protein', kind: 'number', unit: 'g', target: 170, mode: 'atleast', step: 10 },
      { id: 'water', name: 'Water', kind: 'number', unit: 'L', target: 3, mode: 'atleast', step: 0.5 },
      { id: 'sleep', name: 'Sleep', kind: 'number', unit: 'h', target: 7, mode: 'atleast', step: 0.5 },
      { id: 'bodyweight', name: 'Body weight', kind: 'number', unit: 'kg', target: 80, mode: 'track', step: 0.1 },
    ],
  };
})();
