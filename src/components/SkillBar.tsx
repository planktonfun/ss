import { Skill, SkillId, SKILL_COLORS, SKILL_NAMES } from '../game/types';

const PAIRS = [
  { name: 'Needle', skills: [Skill.Stab, Skill.Slash] },
  { name: 'Silk', skills: [Skill.Swing, Skill.Regen] },
];

export const SKILL_HINTS = [
  'Mark an enemy and earn Silk. Follow with Slash.',
  'Sweep the Needle to launch marked enemies.',
  'Hold to swing. Hit mid-combo for 300 base points. Release to charge the Needle.',
  'Spend 4 Silk to heal one life and extend your combo.',
];

// Draw the same eye of the Needle in both attacks and the same knot in both Silk skills.
export function SkillIcon({ skill }: { skill: SkillId }) {
  return (
    <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor"
      strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.6" aria-hidden="true">
      {skill === Skill.Stab && <>
        <circle cx="5" cy="19" r="2.4" />
        <path d="M6 17 21 3 7 18M3 13l5-5m4 12 4-4" />
      </>}
      {skill === Skill.Slash && <>
        <circle cx="5" cy="16" r="2.2" />
        <path d="m7 15 14-7-13 9M4 3c13 1 16 10 10 18C23 14 21 3 4 3Z" />
      </>}
      {skill === Skill.Swing && <>
        <circle cx="18" cy="4" r="2" />
        <path d="m17 6-7 10M3 5c0 11 8 17 18 15M4 16l2 3" />
        <circle cx="9" cy="18" r="2" />
      </>}
      {skill === Skill.Regen && <>
        <path d="M12 21C8 18 2 14 2 8a5.5 5.5 0 0 1 10-3 5.5 5.5 0 0 1 10 3c0 6-6 10-10 13Z" />
        <path d="M8 11h8m-4-4v8" />
      </>}
    </svg>
  );
}

interface SkillBarProps {
  selected: SkillId;
  onSelect: (skill: SkillId) => void;
  onCast?: (skill: SkillId, pointerId: number) => void;
  onRelease?: (pointerId: number) => void;
}

export function SkillBar({ selected, onSelect, onCast, onRelease }: SkillBarProps) {
  return (
    <div className={`skill-bar ${onCast ? 'skill-bar-live' : ''}`} aria-label={onCast ? 'Use a skill' : 'Starting skill'} role="group">
      {PAIRS.map(pair => (
        <div className="skill-pair" key={pair.name} role="group" aria-label={pair.name}>
          <div className="skill-pair-name">{pair.name}</div>
          {pair.skills.map(skill => {
            const active = skill === selected;
            const color = SKILL_COLORS[skill];
            return (
              <button key={skill} type="button" aria-pressed={active}
                aria-label={`${pair.name} ${SKILL_NAMES[skill]}`}
                title={SKILL_HINTS[skill]}
                style={{ color, borderColor: active ? color : undefined,
                  backgroundColor: active ? color + '22' : undefined }}
                onPointerDown={e => {
                  if (!onCast || e.button !== 0) return;
                  e.preventDefault();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  onCast(skill, e.pointerId);
                }}
                onLostPointerCapture={e => onRelease?.(e.pointerId)}
                onClick={e => {
                  if (!onCast || e.detail === 0) onSelect(skill);
                }}
              >
                <kbd>{skill + 1}</kbd>
                <SkillIcon skill={skill} />
                <span>{SKILL_NAMES[skill]}</span>
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}
