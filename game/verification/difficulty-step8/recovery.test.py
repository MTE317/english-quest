import unittest
from recovery import episodes

def fight(b,site,star,questions=5):
    return dict(battle=b,site=site,star=star,questions=questions)
def wipe(b,trip,star):
    return dict(kind='wipe',battle=b,trip=trip,star=star,loot={'lostGold':120})

class RecoveryTest(unittest.TestCase):
    def test_repeat_wipe_and_lower_tier_win_do_not_resolve_real_goal(self):
        trial={'route':[{'trip':1,'target':'end'},{'trip':3,'target':'end'},{'trip':5,'target':'later'}],
            'milestones':{'1':{'node':'end','battle':9}},
            'naturalAcceptance':{'fights':[fight(3,'end',7),fight(4,'easy',4),fight(5,'end',7),
                fight(6,'easy',4),fight(9,'end',7),fight(11,'later',7),fight(12,'easy',4)],
                'clears':[{'site':'easy','battle':4,'bossDefeated':True},
                    {'site':'end','battle':5,'bossDefeated':False}]},
            'economyStep4':{'events':[wipe(3,1,7),wipe(5,3,7),wipe(11,5,7)]}}
        first,second=episodes(trial)
        self.assertEqual((first['clearBattle'],first['repeatedWipes'],first['lostGold']),(9,2,240))
        self.assertEqual((first['fightsToEnd'],first['questionsToEnd'],first['lowerThanTarget']),(4,20,2))
        self.assertEqual((second['status'],second['clearBattle'],second['lowerThanWipe']),('censored',None,1))

    def test_goal_without_boss_counts_when_native_route_marks_completion(self):
        trial={'route':[{'trip':1,'target':'lane','targetStar':5}], 'milestones':{},
            'naturalAcceptance':{'fights':[fight(3,'road',3),fight(5,'road',3)],'clears':[]},
            'step8':{'targetClears':[{'target':'lane','trip':2,'battle':5}]},
            'economyStep4':{'events':[wipe(3,1,3)]}}
        row,=episodes(trial)
        self.assertEqual((row['status'],row['clearBattle'],row['lowerThanTarget']),('cleared',5,1))

    def test_missing_route_and_missing_target_tier_stay_unknown(self):
        trial={'route':[], 'milestones':{}, 'naturalAcceptance':{'fights':[fight(2,'easy',1)],'clears':[]},
            'economyStep4':{'events':[wipe(1,1,7)]}}
        row,=episodes(trial)
        self.assertIsNone(row['targetStar'])
        self.assertIsNone(row['lowerThanTarget'])
        self.assertEqual(row['status'],'target-not-recorded')
        self.assertEqual(row['lowerThanWipe'],1)

if __name__=='__main__':
    unittest.main()
