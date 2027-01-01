import { REMOTE_SLIP, TransientError, type LocalStore, type NewSlip, type Receipt } from '@pocket-ledger/core';
import * as Crypto from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { within } from './net';
import { supabase } from './supabase';

const folder = () => {
  const dir = new Directory(Paths.document, 'receipts');
  if (!dir.exists) dir.create({ intermediates: true });
  return dir;
};

/** Takes or picks a photo, shrinks it, and keeps it in the app's private storage. */
export async function getSlip(source: 'camera' | 'gallery'): Promise<NewSlip | null> {
  if (source === 'camera' && !(await ImagePicker.requestCameraPermissionsAsync()).granted) {
    throw new Error('Camera ki ijazat nahi mili. Phone settings mein ja kar allow karein.');
  }
  const picked = source === 'camera'
    ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'] })
    : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'] });
  const photo = picked.assets?.[0];
  if (!photo) return null;

  // Saving again as JPEG also drops hidden data such as GPS location.
  const context = ImageManipulator.manipulate(photo.uri);
  if (Math.max(photo.width, photo.height) > 1600) {
    context.resize(photo.width >= photo.height ? { width: 1600 } : { height: 1600 });
  }
  const small = await (await context.renderAsync()).saveAsync({ compress: 0.7, format: SaveFormat.JPEG });

  // The camera's own file is in a cache that Android may empty before the upload.
  const id = Crypto.randomUUID();
  const kept = new File(folder(), `${id}.jpg`);
  await new File(small.uri).copy(kept);
  return { id, localUri: kept.uri, sizeBytes: kept.size };
}

async function download(path: string, to: File): Promise<string> {
  const late = () => new TransientError('Slow internet');
  const { data, error } = await supabase.storage.from('receipts').createSignedUrl(path, 180);
  if (error) throw new TransientError(error.message);
  // Saved under a temporary name first, so a broken download is never taken for the photo.
  const part = new File(Paths.cache, `${Crypto.randomUUID()}.part`);
  await within(120_000, File.downloadFileAsync(data.signedUrl, part), late).catch((e: Error) => {
    throw new TransientError(e.message);
  });
  await part.move(to);
  return to.uri;
}

/** For the upload queue. A slip carried over by an edit may have to be fetched first. */
export async function readFile(uri: string): Promise<ArrayBuffer> {
  if (!uri.startsWith(REMOTE_SLIP)) return new File(uri).arrayBuffer();
  const path = uri.slice(REMOTE_SLIP.length);
  const cached = new File(folder(), path.split('/').at(-1)!);
  if (!cached.exists) await download(path, cached);
  return cached.arrayBuffer();
}

/** The photo on this phone, downloaded first if it was added on another device. */
export async function localSlip(receipt: Receipt & { local_uri: string | null }): Promise<string> {
  const carried = receipt.local_uri?.startsWith(REMOTE_SLIP);
  if (receipt.local_uri && !carried && new File(receipt.local_uri).exists) return receipt.local_uri;
  const path = carried ? receipt.local_uri!.slice(REMOTE_SLIP.length) : receipt.storage_path;
  const cached = new File(folder(), path.split('/').at(-1)!); // files are named by the slip's id
  return cached.exists ? cached.uri : download(path, cached);
}

export async function slipDataUri(store: LocalStore, entryId: string): Promise<string[]> {
  const uris = await Promise.all((await store.receipts(entryId)).map(localSlip));
  return Promise.all(uris.map(async (uri) => `data:image/jpeg;base64,${await new File(uri).base64()}`));
}
