# Current material cleanup V1 – reproducible economy assessment

Public runtime: 156 material IDs (12 mana, 12 enhancement stones, 25 equipment
stones, 34 × 3 imprint stones, 3 luck stones). No essence income, payment or
public exchange; all job changes free once the job has been unlocked. V3
allocation and all three stone grade rules unchanged. Five support effects
cost one same-band mana each plus the existing G fee. Equipment search,
imprint targeting and luck still consume the corresponding special stone.
Six obsolete DROP effects replaced by equal-value/range SPD, MND or MP.
This is not a migration: current saves require materialCleanupVersion=1.

## Reward path before and after
Run from repository root:
```sh
BASELINE=1 SAMPLES_PER_SITE=6 node game/verification/material-cleanup/economy.mjs
SAMPLES_PER_SITE=6 node game/verification/material-cleanup/economy.mjs
node game/verification/material-cleanup/guild-and-spending.mjs
```
123 sites × 6 seeds × 2 configurations (738 each). Actual game departure,
encounter generation, victory settlement, banked loot, return to town,
and dismantling. Forced victory, no purchased effects, all encountered
bounties challenged, already-cleared sites, 60% seeded dismantling; remaining
gear valued at its sale price. Net gold excludes healing and purchases;
baseline comparison includes selling ALL old essence and remaining gear.
No first-clear bonanza or guild awards in the repeatable income table.
This is an economic reward-path audit, not a simulated combat survival rate.
Removing an RNG draw shifts subsequent outcomes; sample stochastic changes
are not rate changes.

|★|Runs|Net G before sale|Including gear sales|vs baseline incl essence sales|Mana|Strength|Equipment|Imprint|Luck|Three support G|Mana after 3 support per clear|
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
|1|42|1509|2193|-1.1%|3.52|7.52|1.33|1.95|0.33|490|+0.52|
|2|42|4152|5791|+0.3%|4.48|9.81|1.86|3.19|0.81|490|+1.48|
|3|60|6576|9026|-2.8%|4.23|10.28|1.85|2.27|0.58|1400|+1.23|
|4|60|12971|16886|-4.0%|4.72|11.80|2.17|3.00|0.68|1400|+1.72|
|5|90|22323|28073|-3.4%|4.81|11.59|2.13|2.92|0.56|4450|+1.81|
|6|66|32685|41039|-3.7%|5.36|12.80|2.41|3.48|0.83|4450|+2.36|
|7|72|57088|67412|-1.9%|5.51|12.07|2.10|3.07|0.85|4450|+2.51|
|8|72|78962|92242|-1.5%|5.74|12.56|2.08|3.00|0.60|4450|+2.74|
|9|66|120064|137752|-2.8%|6.09|12.11|2.29|3.27|0.77|16000|+3.09|
|10|60|208067|237898|-2.1%|7.58|13.63|2.57|4.33|1.38|16000|+4.58|
|11|54|230744|265385|+0.0%|4.80|12.06|1.96|2.74|0.31|16000|+1.80|
|12|54|466819|527421|-1.9%|8.11|16.13|2.93|3.85|1.19|16000|+5.11|

Three-support G = physical offense + fire guard + DOT guard once per departure.
Three combat effects last for three battles; reactivation costs again. This
does not imply that continuous three-slot refresh is sustainable. One-slot
or selective use, equipment enhancement and stocking remain intentional.
Gold compensation applies to battle budgets only, not prices, guild or
bounty fixed awards: ★1–12 multipliers 1.14, 1.04, 1.08, 1.04, 1.06, 1.04,
1.06, 1.04, 1.07, 1.05, 1.03, 1.02.

## Guild and learning
All 123 information purchases, with all monsters observed and defeated five
times, every site cleared; actual claim action for every completed reward.
370/370 claimed, including 252 luck stones. No obsolete material awarded.
Total fees and payouts by star; site payouts include full refund and
completion bonus; region/world awards remain one-time.

|★|Information fees|Site rewards G|Net G|Materials (site subtotal)|
|---:|---:|---:|---:|---:|
|1|2200|8800|6600|37|
|2|4200|16800|12600|39|
|3|12300|49200|36900|56|
|4|24500|98000|73500|60|
|5|66000|330000|264000|85|
|6|57500|287500|230000|67|
|7|127000|635000|508000|74|
|8|176000|880000|704000|74|
|9|248000|1488000|1240000|73|
|10|334000|2004000|1670000|68|
|11|470000|2820000|2350000|49|
|12|698000|4188000|3490000|57|

Study rewards are 60 minutes per choice: strength (unchanged), equipment
star-legal and uniformly chosen (1–3), imprint uniformly selected among 34
families (1–3), luck (always 1). The grade odds by ticket bands ★1–2 / 3–4 /
5–8 / 9–12 are imprint 90/9/1, 82/16/2, 70/25/5, 55/35/10 and luck
95/4.5/0.5, 90/9/1, 82/16/2, 70/25/5 percent (low/mid/high). Luck is kept
scarce. Neither study nor one-time guild prizes are assumed in repeat income.
Historical fixture-only source tables remain for regression comparisons;
current registry, validation, payment, UI and drop paths exclude them.
