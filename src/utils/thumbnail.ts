import { MemberTone } from '../types/domain';

const STOP_WORDS = new Set(['&', 'and', 'of', 'the', 'in', 'on', 'for', 'with', '+', '-']);

/**
 * Generates an intentional 1-2 character monogram from a Space or Activity Space name.
 * Examples:
 * - "AZ & Hazel" -> "AZ"
 * - "Learning" -> "L"
 * - "Seerah Reading" -> "SR"
 */
export function generateSpaceMonogram(name: string): string {
  const cleaned = name.trim();
  if (!cleaned) return 'S';

  const tokens = cleaned
    .split(/[\s\-_/]+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0 && !STOP_WORDS.has(t.toLowerCase()));

  if (tokens.length === 0) {
    return cleaned.slice(0, 2).toUpperCase();
  }

  const first = tokens[0];
  if (first.length === 2 && first === first.toUpperCase() && /^[A-Z0-9]{2}$/.test(first)) {
    return first;
  }

  if (tokens.length === 1) {
    return first.charAt(0).toUpperCase();
  }

  const second = tokens[1];
  return `${first.charAt(0)}${second.charAt(0)}`.toUpperCase();
}

export function getTonePalette(tone: MemberTone): {
  bg: string;
  border: string;
  text: string;
  glow: string;
} {
  switch (tone) {
    case 'blue':
    case 'indigo':
      return {
        bg: 'linear-gradient(145deg, #252525 0%, #141414 100%)',
        border: 'rgba(241, 241, 237, 0.18)',
        text: '#F1F1ED',
        glow: 'rgba(255, 255, 255, 0.04)',
      };
    case 'teal':
      return {
        bg: 'linear-gradient(145deg, #1E2422 0%, #121514 100%)',
        border: 'rgba(154, 184, 174, 0.22)',
        text: '#D8E3DF',
        glow: 'rgba(154, 184, 174, 0.05)',
      };
    case 'amber':
      return {
        bg: 'linear-gradient(145deg, #272219 0%, #14120E 100%)',
        border: 'rgba(201, 167, 106, 0.24)',
        text: '#E6D2AE',
        glow: 'rgba(201, 167, 106, 0.05)',
      };
    case 'rose':
      return {
        bg: 'linear-gradient(145deg, #282022 0%, #151112 100%)',
        border: 'rgba(204, 158, 166, 0.22)',
        text: '#E6CED3',
        glow: 'rgba(204, 158, 166, 0.05)',
      };
    case 'slate':
    default:
      return {
        bg: 'linear-gradient(145deg, #212121 0%, #121212 100%)',
        border: 'rgba(153, 155, 154, 0.22)',
        text: '#DCDCD8',
        glow: 'rgba(255, 255, 255, 0.03)',
      };
  }
}

export function pickToneForName(name: string): MemberTone {
  const tones: MemberTone[] = ['slate', 'blue', 'teal', 'amber', 'indigo'];
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return tones[hash % tones.length];
}
