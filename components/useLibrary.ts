import { useEffect, useState } from 'react';
import { browser } from 'wxt/browser';
import { createRepository, STORAGE_KEY } from '@/lib/repository';
import { UNREADABLE_STORE, type Library } from '@/lib/store';

const repository = createRepository(browser.storage.local);

/** Saved records, kept up to date with changes made in any window. Null while loading. */
export function useLibrary(): Library | null {
  const [library, setLibrary] = useState<Library | null>(null);

  useEffect(() => {
    let latest = 0;
    const load = async () => {
      const request = (latest += 1);
      const next = await repository
        .read()
        .catch((): Library => ({ opportunities: [], evidence: [], problem: UNREADABLE_STORE }));
      // An older read must not replace a newer one.
      if (request === latest) setLibrary(next);
    };
    const onChanged = (changes: Record<string, unknown>) => {
      if (STORAGE_KEY in changes) void load();
    };
    browser.storage.onChanged.addListener(onChanged);
    void load();
    return () => {
      latest = -1;
      browser.storage.onChanged.removeListener(onChanged);
    };
  }, []);

  return library;
}
