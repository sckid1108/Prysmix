// The background worker that decodes pictures with ImageMagick, so a large one never freezes the
// window. The page starts it when the first such file opens (viewers/magick.ts).
import { answerMagick, type MagickRequest } from './magick-decode';

self.addEventListener('message', (event: MessageEvent<MagickRequest>) => {
  void answerMagick(event.data, (reply, transfer) => { self.postMessage(reply, { transfer }); });
});
