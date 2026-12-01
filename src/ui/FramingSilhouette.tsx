import type { JewelryCategory } from '../assets';

export interface FramingSilhouetteProps {
  category: JewelryCategory;
}

const PREPARATION_TIPS: Record<JewelryCategory, string> = {
  ring: 'Remove existing rings · Show back of hand flat inside outline',
  bracelet: 'Expose bare forearm & wrist · Align inside brackets',
  watch: 'Expose bare wrist · Align wrist inside brackets',
  'watch-set': 'Expose bare forearm & wrist · Align inside brackets',
  earring: 'Pull hair behind ears · Center face in oval',
  necklace: 'Keep collarbone clear · Avoid high collars or scarves',
};

export function FramingSilhouette({ category }: FramingSilhouetteProps) {
  return (
    <div className="guide-silhouette" aria-hidden="true">
      {category === 'ring' && (
        <svg viewBox="0 0 200 200" className="guide-svg">
          <path
            d="M62 170 L66 115 L52 105 Q46 95 56 88 L72 95 L74 48 Q74 38 82 38 Q90 38 90 48 L92 86 L96 34 Q96 24 104 24 Q112 24 112 34 L112 86 L120 42 Q120 32 128 32 Q136 32 136 42 L134 92 L144 62 Q144 54 151 54 Q158 54 158 64 L148 128 L138 170 Z"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeDasharray="6 4"
          />
        </svg>
      )}

      {(category === 'bracelet' || category === 'watch' || category === 'watch-set') && (
        <svg viewBox="0 0 200 200" className="guide-svg">
          <path
            d="M72 180 L76 75 Q78 52 100 50 Q122 52 124 75 L128 180"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeDasharray="6 4"
          />
          <rect
            x="64"
            y="84"
            width="72"
            height="34"
            rx="10"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          />
        </svg>
      )}

      {category === 'earring' && (
        <svg viewBox="0 0 200 200" className="guide-svg">
          <ellipse
            cx="100"
            cy="96"
            rx="46"
            ry="62"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeDasharray="6 4"
          />
          <circle cx="52" cy="105" r="7" fill="none" stroke="currentColor" strokeWidth="2" />
          <circle cx="148" cy="105" r="7" fill="none" stroke="currentColor" strokeWidth="2" />
        </svg>
      )}

      {category === 'necklace' && (
        <svg viewBox="0 0 200 200" className="guide-svg">
          <ellipse
            cx="100"
            cy="52"
            rx="28"
            ry="34"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeDasharray="6 4"
          />
          <path
            d="M36 168 L52 118 Q100 100 148 118 L164 168"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeDasharray="6 4"
          />
        </svg>
      )}

      <span className="guide-checklist">{PREPARATION_TIPS[category]}</span>
    </div>
  );
}
