const gameQuestions = [
  // EASY MISSION (Items 1 - 5)
  {
    id: 1,
    mission: "Easy Mission",
    problem: "The clan collected 15.20 L elixir then used 6.30 L for training troops. How many liters of elixir remain?",
    steps: {
      step1: {
        title: "1A. Scout Base (Understand)",
        options: [
          { label: "A. Given: 15.20 L collected, 6.30 L used │ Asked: Remaining elixir", correct: true },
          { label: "B. Given: 15.20 L used, 6.30 L collected │ Asked: Total elixir", correct: false },
          { label: "C. Given: 21.50 L elixir │ Asked: Liters collected", correct: false },
          { label: "D. Given: 8.90 L elixir │ Asked: Liters used", correct: false }
        ]
      },
      step2: {
        title: "1B. Map Route (Devise Plan)",
        options: [
          { label: "A. 15.20 - 6.30 = N", correct: true },
          { label: "B. 15.20 + 6.30 = N", correct: false },
          { label: "C. 15.20 × 6.30 = N", correct: false },
          { label: "D. 15.20 ÷ 6.30 = N", correct: false }
        ]
      },
      step3: {
        title: "1C. Deploy Troops (Compute)",
        options: [
          { label: "A. 8.90 L", correct: true },
          { label: "B. 21.50 L", correct: false },
          { label: "C. 95.76 L", correct: false },
          { label: "D. 2.41 L", correct: false }
        ]
      },
      step4: {
        title: "1D. Check Victory (Look Back)",
        options: [
          { label: "A. 8.90 + 6.30 = 15.20 L", correct: true },
          { label: "B. 15.20 - 8.90 = 6.30 L", correct: false },
          { label: "C. 8.90 × 6.30 = 15.20 L", correct: false },
          { label: "D. 15.20 ÷ 6.30 = 8.90 L", correct: false }
        ]
      }
    }
  },
  {
    id: 2,
    mission: "Easy Mission",
    problem: "Warrior A ran 8.75 km while Warrior B ran 3.50 km less than Warrior A. What is the distance run by Warrior B?",
    steps: {
      step1: {
        title: "2A. Scout Base (Understand)",
        options: [
          { label: "A. Given: 8.75 km (A), 3.50 km less │ Asked: Distance of B", correct: true },
          { label: "B. Given: 8.75 km (B), 3.50 km less │ Asked: Distance of A", correct: false },
          { label: "C. Given: 12.25 km total │ Asked: Combined distance", correct: false },
          { label: "D. Given: 3.50 km (A), 8.75 km more │ Asked: Difference in speed", correct: false }
        ]
      },
      step2: {
        title: "2B. Map Route (Devise Plan)",
        options: [
          { label: "A. 8.75 - 3.50 = N", correct: true },
          { label: "B. 8.75 + 3.50 = N", correct: false },
          { label: "C. 8.75 × 3.50 = N", correct: false },
          { label: "D. 8.75 ÷ 3.50 = N", correct: false }
        ]
      },
      step3: {
        title: "2C. Deploy Troops (Compute)",
        options: [
          { label: "A. 5.25 km", correct: true },
          { label: "B. 12.25 km", correct: false },
          { label: "C. 30.63 km", correct: false },
          { label: "D. 2.50 km", correct: false }
        ]
      },
      step4: {
        title: "2D. Check Victory (Look Back)",
        options: [
          { label: "A. 5.25 + 3.50 = 8.75 km", correct: true },
          { label: "B. 8.75 - 5.25 = 3.50 km", correct: false },
          { label: "C. 5.25 × 3.50 = 8.75 km", correct: false },
          { label: "D. 12.25 - 3.50 = 5.25 km", correct: false }
        ]
      }
    }
  },

  // AVERAGE MISSION (Items 6 - 10)
  {
    id: 6,
    mission: "Average Mission",
    problem: "One elixir potion costs ₱12.50. You buy 3 potions and pay ₱100.00. How much change will you receive?",
    steps: {
      step1: {
        title: "6A. Scout Base (Understand)",
        options: [
          { label: "A. Given: ₱12.50 each, 3 potions, ₱100 money │ Asked: Change", correct: true },
          { label: "B. Given: ₱37.50 total │ Asked: Price per potion", correct: false },
          { label: "C. Given: ₱100 each, 3 potions │ Asked: Total cost", correct: false },
          { label: "D. Given: ₱12.50 paid, ₱100 price │ Asked: Number of potions", correct: false }
        ]
      },
      step2: {
        title: "6B. Map Route (Devise Plan)",
        options: [
          { label: "A. 100 - (12.50 × 3) = N", correct: true },
          { label: "B. 100 + (12.50 × 3) = N", correct: false },
          { label: "C. (100 - 12.50) × 3 = N", correct: false },
          { label: "D. (100 ÷ 3) - 12.50 = N", correct: false }
        ]
      },
      step3: {
        title: "6C. Deploy Troops (Compute)",
        options: [
          { label: "A. ₱62.50", correct: true },
          { label: "B. ₱137.50", correct: false },
          { label: "C. ₱37.50", correct: false },
          { label: "D. ₱87.50", correct: false }
        ]
      },
      step4: {
        title: "6D. Check Victory (Look Back)",
        options: [
          { label: "A. 62.50 + 37.50 = 100.00", correct: true },
          { label: "B. 100 - 62.50 = 12.50", correct: false },
          { label: "C. 62.50 × 3 = 100.00", correct: false },
          { label: "D. 37.50 - 12.50 = 62.50", correct: false }
        ]
      }
    }
  },

  // HARD MISSION (Items 11 - 15)
  {
    id: 11,
    mission: "Hard Mission",
    problem: "A clan spent ₱325.50 on wall rings and ₱412.25 on builder potions. If 5 members shared the total cost equally, how much did each pay?",
    steps: {
      step1: {
        title: "11A. Scout Base (Understand)",
        options: [
          { label: "A. Given: ₱325.50 rings, ₱412.25 potions, 5 members │ Asked: Share per member", correct: true },
          { label: "B. Given: ₱737.75 total │ Asked: Cost of rings", correct: false },
          { label: "C. Given: ₱325.50 total, 5 potions │ Asked: Total spent", correct: false },
          { label: "D. Given: 5 rings, ₱412.25 each │ Asked: Remaining gold", correct: false }
        ]
      },
      step2: {
        title: "11B. Map Route (Devise Plan)",
        options: [
          { label: "A. (325.50 + 412.25) ÷ 5 = N", correct: true },
          { label: "B. (412.25 - 325.50) ÷ 5 = N", correct: false },
          { label: "C. (325.50 + 412.25) × 5 = N", correct: false },
          { label: "D. 325.50 + (412.25 ÷ 5) = N", correct: false }
        ]
      },
      step3: {
        title: "11C. Deploy Troops (Compute)",
        options: [
          { label: "A. ₱147.55", correct: true },
          { label: "B. ₱737.75", correct: false },
          { label: "C. ₱17.35", correct: false },
          { label: "D. ₱407.95", correct: false }
        ]
      },
      step4: {
        title: "11D. Check Victory (Look Back)",
        options: [
          { label: "A. 147.55 × 5 = 737.75", correct: true },
          { label: "B. 147.55 ÷ 5 = 29.51", correct: false },
          { label: "C. 737.75 - 147.55 = 325.50", correct: false },
          { label: "D. 147.55 + 5 = 737.75", correct: false }
        ]
      }
    }
  },

  // BONUS BOSS MISSION (Items 16 - 20)
  {
    id: 16,
    mission: "Bonus Mission",
    problem: "A treasury has ₱1,250.00. They spend 0.4 of it on upgrades and ₱315.50 on troops. How much money remains?",
    steps: {
      step1: {
        title: "16A. Scout Base (Understand)",
        options: [
          { label: "A. Given: ₱1,250.00 treasury, 0.4 upgrades, ₱315.50 troops │ Asked: Remaining money", correct: true },
          { label: "B. Given: ₱1,250.00 spent │ Asked: Total treasury", correct: false },
          { label: "C. Given: ₱500.00 treasury, 0.4 troops │ Asked: Upgrade cost", correct: false },
          { label: "D. Given: ₱315.50 upgrades, 0.4 remaining │ Asked: Troops bought", correct: false }
        ]
      },
      step2: {
        title: "16B. Map Route (Devise Plan)",
        options: [
          { label: "A. 1250 - [(1250 × 0.4) + 315.50] = N", correct: true },
          { label: "B. (1250 × 0.4) + 315.50 = N", correct: false },
          { label: "C. (1250 - 315.50) × 0.4 = N", correct: false },
          { label: "D. 1250 + (1250 × 0.4) - 315.50 = N", correct: false }
        ]
      },
      step3: {
        title: "16C. Deploy Troops (Compute)",
        options: [
          { label: "A. ₱434.50", correct: true },
          { label: "B. ₱815.50", correct: false },
          { label: "C. ₱500.00", correct: false },
          { label: "D. ₱373.80", correct: false }
        ]
      },
      step4: {
        title: "16D. Check Victory (Look Back)",
        options: [
          { label: "A. 434.50 + 500.00 + 315.50 = 1250.00", correct: true },
          { label: "B. 1250.00 - 434.50 = 500.00", correct: false },
          { label: "C. 434.50 + 315.50 = 1250.00", correct: false },
          { label: "D. 500.00 - 315.50 = 434.50", correct: false }
        ]
      }
    }
  }
];
