import type { TensorflowModel } from 'react-native-fast-tflite';

// The camera's pose model (0317): MoveNet SinglePose Lightning, from the
// address Admin keeps (rep_config.pose_model_url), downloaded once and
// kept on the phone. Only loaded on a 1.3.0 build (HAS_POSE), through a
// require, so 1.2.0 phones never touch react-native-fast-tflite.

let loading: { url: string; p: Promise<TensorflowModel> } | null = null;

function fileName(url: string): string {
  let h = 0;
  for (let i = 0; i < url.length; i++) h = (h * 31 + url.charCodeAt(i)) | 0;
  return `pose-${(h >>> 0).toString(36)}.tflite`;
}

export function loadPoseModel(url: string): Promise<TensorflowModel> {
  if (loading && loading.url === url) return loading.p;
  const p = (async () => {
    /* eslint-disable @typescript-eslint/no-var-requires */
    const { File, Paths } = require('expo-file-system') as typeof import('expo-file-system');
    const { loadTensorflowModel } = require('react-native-fast-tflite') as typeof import('react-native-fast-tflite');
    /* eslint-enable @typescript-eslint/no-var-requires */
    const file = new File(Paths.document, fileName(url));
    if (!file.exists || (file.size ?? 0) < 100_000) {
      await File.downloadFileAsync(url, file, { idempotent: true });
    }
    try {
      return await loadTensorflowModel({ url: file.uri }, []);
    } catch (e) {
      // A bad download: forget it, so the next try fetches again.
      try {
        file.delete();
      } catch {
        // Gone already.
      }
      throw e;
    }
  })();
  loading = { url, p };
  p.catch(() => {
    if (loading?.p === p) loading = null;
  });
  return p;
}
