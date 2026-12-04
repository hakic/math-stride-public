import {
  FactMemory,
  loadFactMemory,
  saveFactMemory,
  mergeFactMemory,
} from './factMemory';
import { fetchFirestoreFactMemory, syncFactMemoryToFirestore } from './firebase';

/**
 * Pull the cloud memory, merge with the local one and store the result locally.
 * Returns the merged memory. Cloud failures are non-fatal (local memory is kept).
 */
export async function pullFactMemory(): Promise<FactMemory> {
  const local = loadFactMemory();
  try {
    const remote = await fetchFirestoreFactMemory();
    if (!remote) return local;
    const merged = mergeFactMemory(local, remote);
    saveFactMemory(merged);
    return merged;
  } catch (e) {
    console.warn('Fact memory pull failed:', e);
    return local;
  }
}

/** Pull + merge, then push the merged memory back to the cloud. */
export async function pushFactMemory(): Promise<void> {
  try {
    const merged = await pullFactMemory();
    await syncFactMemoryToFirestore(merged);
  } catch (e) {
    console.warn('Fact memory push failed:', e);
  }
}
