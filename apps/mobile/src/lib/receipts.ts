import type { LocalStore, Receipt } from '@pocket-ledger/core';
import * as Crypto from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { supabase } from './supabase';

export interface PreparedSlip {
  id: string;
  localUri: string;
  sizeBytes: number;
}

const folder = () => {
  const dir = new Directory(Paths.document, 'receipts');
  if (!dir.exists) dir.create({ intermediates: true });
  return dir;
};

/** Takes or picks a photo, shrinks it, and keeps it in the app's private storage. */
export async function getSlip(source: 'camera' | 'gallery'): Promise<PreparedSlip | null> {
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

export const readFile = (uri: string): Promise<ArrayBuffer> => new File(uri).arrayBuffer();

/** The photo on this phone, downloaded first if it was added on another device. */
export async function localSlip(receipt: Receipt & { local_uri: string | null }): Promise<string> {
  if (receipt.local_uri && new File(receipt.local_uri).exists) return receipt.local_uri;
  const cached = new File(folder(), `${receipt.id}.jpg`);
  if (cached.exists) return cached.uri;
  const { data, error } = await supabase.storage.from('receipts').createSignedUrl(receipt.storage_path, 60);
  if (error) throw error;
  return (await File.downloadFileAsync(data.signedUrl, cached)).uri;
}

export async function slipDataUri(store: LocalStore, entryId: string): Promise<string[]> {
  const uris = await Promise.all((await store.receipts(entryId)).map(localSlip));
  return Promise.all(uris.map(async (uri) => `data:image/jpeg;base64,${await new File(uri).base64()}`));
}
