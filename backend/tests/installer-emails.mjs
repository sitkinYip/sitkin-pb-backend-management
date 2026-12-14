import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";
import { setTimeout } from "node:timers/promises";

export async function installerEmails(directory) {
  // PocketBase can create the installer after health succeeds. On a Docker
  // bind mount an open host reader can keep seeing the pre-install snapshot.
  for (let attempt = 0; attempt < 400; attempt++) {
    const db = new DatabaseSync(join(directory, "data.db"), { readOnly: true });
    try {
      const emails = db.prepare("SELECT email FROM _superusers ORDER BY id").all().map((row) => row.email);
      if (emails.length) return emails;
    } finally {
      db.close();
    }
    await setTimeout(50);
  }
  throw new Error("PocketBase 0.40.1 did not provision the first-boot installer");
}
