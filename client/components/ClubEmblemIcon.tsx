import { getClubEmblemDef, type ClubEmblemId } from '@shared/clubs';

interface ClubEmblemIconProps {
  emblemId: ClubEmblemId;
  size?: number;
  className?: string;
}

export function ClubEmblemIcon({
  emblemId,
  size = 24,
  className = '',
}: ClubEmblemIconProps) {
  const def = getClubEmblemDef(emblemId);

  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      className={className}
      aria-hidden="true"
    >
      <rect
        x="1"
        y="1"
        width="22"
        height="22"
        rx="6"
        fill={def.bg}
        stroke={def.primary}
        strokeOpacity="0.55"
        strokeWidth="1.25"
      />

      {emblemId === 'sun' && (
        <g strokeLinecap="round">
          <g stroke={def.secondary} strokeWidth="1.6">
            <line x1="12" y1="4.2" x2="12" y2="6.2" />
            <line x1="12" y1="17.8" x2="12" y2="19.8" />
            <line x1="4.2" y1="12" x2="6.2" y2="12" />
            <line x1="17.8" y1="12" x2="19.8" y2="12" />
            <line x1="6.5" y1="6.5" x2="7.9" y2="7.9" />
            <line x1="16.1" y1="16.1" x2="17.5" y2="17.5" />
            <line x1="17.5" y1="6.5" x2="16.1" y2="7.9" />
            <line x1="7.9" y1="16.1" x2="6.5" y2="17.5" />
          </g>
          <circle cx="12" cy="12" r="4.2" fill={def.primary} />
          <circle cx="11" cy="11" r="1.4" fill={def.secondary} />
        </g>
      )}

      {emblemId === 'moon' && (
        <g>
          <path
            d="M14.5 5.4a6.7 6.7 0 1 0 4.3 11.7 5.4 5.4 0 0 1-4.3-11.7Z"
            fill={def.primary}
          />
          <circle cx="16.2" cy="7.6" r="1.1" fill={def.secondary} />
          <circle cx="18.2" cy="10.8" r="0.7" fill={def.secondary} />
        </g>
      )}

      {emblemId === 'leaf' && (
        <g>
          <path
            d="M18.2 5.8C11.4 5.8 6.4 9.5 6.4 16c0 1.1.3 1.9.7 2.4.5.4 1.3.7 2.4.7 6.5 0 8.7-5.5 8.7-13.3Z"
            fill={def.primary}
          />
          <path
            d="M6.4 18.2c2.5-3.1 5.4-5.9 9.2-8.2"
            fill="none"
            stroke={def.secondary}
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </g>
      )}

      {emblemId === 'paw' && (
        <g fill={def.primary}>
          <circle cx="7.4" cy="9.4" r="1.8" fill={def.secondary} />
          <circle cx="12" cy="7.5" r="2" fill={def.secondary} />
          <circle cx="16.6" cy="9.4" r="1.8" fill={def.secondary} />
          <path d="M12 11.4c-2.8 0-4.8 2-4.8 4.2 0 1.6 1.3 2.7 2.9 2.7.8 0 1.4-.3 1.9-.3s1.1.3 1.9.3c1.6 0 2.9-1.1 2.9-2.7 0-2.2-2-4.2-4.8-4.2Z" />
        </g>
      )}

      {emblemId === 'cup' && (
        <g>
          <path
            d="M9.5 7.4c0-1 .8-1.4.8-2.2M13 7.4c0-1 .8-1.4.8-2.2"
            fill="none"
            stroke={def.secondary}
            strokeWidth="1.4"
            strokeLinecap="round"
          />
          <path
            d="M6.5 9.8h9.4v5.2a3.6 3.6 0 0 1-3.6 3.6h-2.2a3.6 3.6 0 0 1-3.6-3.6V9.8Z"
            fill={def.primary}
          />
          <path
            d="M15.9 10.8h1.5a2 2 0 0 1 0 4h-1.5"
            fill="none"
            stroke={def.secondary}
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </g>
      )}

      {emblemId === 'star' && (
        <g>
          <path
            d="M12 4.5l2.1 4.6 5 .6-3.7 3.4 1 4.9-4.4-2.5-4.4 2.5 1-4.9-3.7-3.4 5-.6L12 4.5Z"
            fill={def.primary}
          />
          <circle cx="12" cy="12" r="1.7" fill={def.secondary} />
        </g>
      )}

      {emblemId === 'lantern' && (
        <g>
          <rect x="9.6" y="4.5" width="4.8" height="1.8" rx="0.8" fill={def.secondary} />
          <rect x="7" y="6.8" width="10" height="10.4" rx="4.6" fill={def.primary} />
          <ellipse cx="12" cy="12" rx="2.4" ry="3.8" fill={def.secondary} opacity="0.85" />
          <rect x="9.6" y="17.7" width="4.8" height="1.8" rx="0.8" fill={def.secondary} />
        </g>
      )}

      {emblemId === 'music' && (
        <g>
          <path
            d="M10 16.2V7.2l7.2-1.6v8.8"
            fill="none"
            stroke={def.secondary}
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <ellipse cx="8.2" cy="16.6" rx="2.4" ry="1.9" fill={def.primary} />
          <ellipse cx="15.4" cy="14.9" rx="2.4" ry="1.9" fill={def.primary} />
        </g>
      )}

      {emblemId === 'fish' && (
        <g>
          <path
            d="M19.2 12c-2.2-3.4-5.4-4.6-8.6-3.7L6.5 6.4l1.1 3.6-1.8 2 1.8 2-1.1 3.6 4.1-1.9c3.2.9 6.4-.3 8.6-3.7Z"
            fill={def.primary}
          />
          <circle cx="15.2" cy="11.2" r="1.1" fill={def.bg} />
          <path
            d="M12.2 9.4a3.2 3.2 0 0 0 0 5.2"
            fill="none"
            stroke={def.secondary}
            strokeWidth="1.3"
            strokeLinecap="round"
          />
        </g>
      )}

      {emblemId === 'book' && (
        <g>
          <path
            d="M5.2 7.2c2.4 0 4.8.6 6.8 2 2-1.4 4.4-2 6.8-2v10c-2.4 0-4.8.5-6.8 1.8-2-1.3-4.4-1.8-6.8-1.8v-10Z"
            fill={def.primary}
          />
          <line
            x1="12"
            y1="9.2"
            x2="12"
            y2="18.8"
            stroke={def.bg}
            strokeWidth="1.4"
          />
          <path
            d="M7.4 10.6h2.6M7.4 13.4h2.6M14 10.6h2.6M14 13.4h2.6"
            stroke={def.secondary}
            strokeWidth="1.3"
            strokeLinecap="round"
          />
        </g>
      )}

      {emblemId === 'sword' && (
        <g strokeLinecap="round" strokeLinejoin="round">
          <path
            d="M17.8 6.2l-8.2 8.2"
            stroke={def.secondary}
            strokeWidth="2.4"
          />
          <path
            d="M17.8 6.2l-2.6.4-5.6 5.6 2.2 2.2 5.6-5.6.4-2.6Z"
            fill={def.primary}
          />
          <path
            d="M7.6 12.2l4.2 4.2M6.2 17.8l2.8-2.8"
            stroke={def.primary}
            strokeWidth="2"
          />
          <circle cx="6.2" cy="17.8" r="1.3" fill={def.secondary} />
        </g>
      )}

      {emblemId === 'crown' && (
        <g>
          <path
            d="M5.2 17.2L6.4 9.5l3.8 3.2L12 7.4l1.8 5.3 3.8-3.2 1.2 7.7H5.2Z"
            fill={def.primary}
          />
          <circle cx="6.4" cy="8.2" r="1.1" fill={def.secondary} />
          <circle cx="12" cy="6.2" r="1.2" fill={def.secondary} />
          <circle cx="17.6" cy="8.2" r="1.1" fill={def.secondary} />
        </g>
      )}
    </svg>
  );
}
