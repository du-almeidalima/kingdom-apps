/** Personal Note a publisher writes about a Territory, kept only on their own device and never sent to the server. */
export type TerritoryNote = {
  territoryId: string;
  text: string;
  /** ISO 8601, so a note stays serializable in local storage and in backup files. */
  createdAt: string;
  /** ISO 8601, so a note stays serializable in local storage and in backup files. */
  updatedAt: string;
};
