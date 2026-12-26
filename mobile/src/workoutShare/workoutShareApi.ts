import { supabase } from '../lib/supabase';
import { noteRecordingShare } from '../record/recordApi';

// The workout share card's counts (0504): what was shared, never the picture.

export type SharePicture = 'track' | 'route' | 'photo' | 'sticker';
export type ShareSize = 'story' | 'post' | 'square';
export type SkyPick = 'auto' | 'dawn' | 'day' | 'night';

export function noteWorkoutShare(p: {
  sessionId: string | null;
  picture: SharePicture;
  size: ShareSize;
  sky: SkyPick;
  shown: 'dawn' | 'day' | 'night' | null;
  weather: 'rain' | 'snow' | null;
  metrics: string[];
  action: 'share' | 'copy';
}): void {
  if (!supabase) return;
  Promise.resolve(
    supabase.rpc('note_workout_share', {
    p_session: p.sessionId,
    p_picture: p.picture,
    p_size: p.size,
    p_sky: p.sky,
    p_shown: p.shown,
    p_weather: p.weather,
    p_metrics: p.metrics,
    p_action: p.action,
    }),
  )
    .then(({ error }) => {
      // A server without 0504 still counts the route's share (0321).
      if (error && p.action === 'share' && p.sessionId) noteRecordingShare(p.sessionId);
    })
    .catch(() => {});
}

export interface WorkoutShareOverview {
  tried: number;
  people_7d: number;
  shares_7d: number;
  copies_7d: number;
  sky_changed_7d: number;
  weather_7d: number;
  pictures: Record<string, number>;
  sizes: Record<string, number>;
  skies: Record<string, number>;
  metrics: { metric: string; count: number }[];
}

export async function getWorkoutShareOverview(): Promise<WorkoutShareOverview> {
  if (!supabase) throw new Error('No server.');
  const { data, error } = await supabase.rpc('admin_workout_share_overview');
  if (error) throw error;
  return data as WorkoutShareOverview;
}
