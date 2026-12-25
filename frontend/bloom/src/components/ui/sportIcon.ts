import type { Exercise } from "../../features/exercises/api.ts";
import {
    Activity, Baseball, Basketball, Bike, BoxingGlove, Cricket, Dumbbell, Football, Golf, Gymnastics, Handball, Hiking, Hockey, Horse, IceSkate, Jump, Kayak, Kitesurf,
    MartialArts, MountainFlag, MusicNote, NordicWalk, Padel, RollerSkate, Row, Rugby, Run, Sailboat, ScubaDive, Skateboard, Ski, Sledding, Snowboard, Snowmobile,
    Snowshoe, Soccer, SportShoe, Sprint, Stairs, Surf, Swim, Swords, Tennis, Timer, Volleyball, Walk, Wheelchair, Whistle, Wrestling, Yoga, type Icon,
} from "../icons/index.tsx";

/** The first that fits wins, so the narrower name comes first ("table tennis" before "tennis", "stair climber" before "climbing"). */
const BY_NAME: [RegExp, Icon][] = [
    [/snow ?board/, Snowboard],
    [/snow ?shoe/, Snowshoe],
    [/snow ?mobil/, Snowmobile],
    [/\bski(s|ing|ën|en)?\b|cross.?country/, Ski],
    [/sledding|toboggan|sleeën|rodeln/, Sledding],
    [/ice.?skat|schaats|eislauf|patin(age)? à glace/, IceSkate],
    [/(inline|roller).?(skat|blad)|skeeler/, RollerSkate],
    [/skate ?board/, Skateboard],
    [/kite/, Kitesurf],
    [/surf|paddle ?board|\bsup\b/, Surf],
    [/sail|zeilen|segeln/, Sailboat],
    [/kayak|kajak|cano[eë]|kano/, Kayak],
    [/\brow(ing|er)?\b|roeien|rudern/, Row],
    [/scuba|snorkel|\bdiving\b|duiken/, ScubaDive],
    [/swim|aqua|water ?polo|zwem|schwimm|natation/, Swim],
    [/basketbal/, Basketball],
    [/volleybal/, Volleyball],
    [/handbal/, Handball],
    [/rugby/, Rugby],
    [/american football/, Football],
    [/soccer|futsal|football|voetbal|fu(ß|ss)ball/, Soccer],
    [/cricket/, Cricket],
    [/hockey|lacrosse/, Hockey],
    [/baseball|softball/, Baseball],
    [/golf/, Golf],
    [/padel|pickle ?ball|table tennis|ping.?pong|tafeltennis|tischtennis/, Padel],
    [/tennis|badminton|squash|racquet/, Tennis],
    [/wrestl|jiu|\bbjj\b|grappl|judo|worstel/, Wrestling],
    [/kick.?box|muay|karate|taekwondo|martial|kung/, MartialArts],
    [/\bbox(ing|en|e)\b/, BoxingGlove],
    [/fencing|schermen|escrime/, Swords],
    [/stair|versa ?climber|step ?mill|trap(pen)?lopen/, Stairs],
    [/climb|boulder|klimmen|klettern|escalade/, MountainFlag],
    [/yoga|pilates|meditat|breath/, Yoga],
    [/stretch|mobility|foam roll|gymnast|rekken/, Gymnastics],
    [/danc|\bdans|tanz|zumba/, MusicNote],
    [/horse|equestrian|paardrij|reiten|équitation/, Horse],
    [/wheelchair|rolstoel/, Wheelchair],
    [/nordic walk/, NordicWalk],
    [/ruck/, Hiking],
    [/\bsprints?\b/, Sprint],
    [/jump(ing)? ?rope|skipping|touwtje/, Jump],
    [/elliptical|cross ?trainer/, SportShoe],
    [/crossfit|battle rope|\bsled\b/, Dumbbell],
    [/frisbee/, Whistle],
    [/\bbik(e|ing)\b|cycl|fiets/, Bike],
];
const BY_DISCIPLINE: Partial<Record<NonNullable<Exercise["discipline"]>, Icon>> = { Run, Ride: Bike, Swim, Walk, Hike: Hiking, Row };

/** The icon of a cardio exercise: its sport by name, else its discipline, else a pulse. Works for the ones you add yourself too. */
export function sportIcon(exercise: Pick<Exercise, "name" | "discipline"> | null | undefined): Icon {
    if (!exercise) return Activity;
    const name = exercise.name.toLowerCase();
    return BY_NAME.find(([re]) => re.test(name))?.[1]
        ?? (exercise.discipline && BY_DISCIPLINE[exercise.discipline])
        ?? (/hiit|interval|tabata|circuit|triathlon/.test(name) ? Timer : Activity);
}
