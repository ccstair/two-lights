/* https://lantern-ship.pages.dev/relays. Cloudflare Pages runs this when a phone asks; every other address is a plain file (see _routes.json). To rent from somebody else, change the one line. */
import { answerRelays } from '../service/answer.js';
import { rentFromCloudflare } from '../service/cloudflare.js';

export const onRequestGet = ({ env }) => answerRelays(seconds => rentFromCloudflare(env, seconds));
