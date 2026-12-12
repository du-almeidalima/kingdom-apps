import { inject, Injectable } from '@angular/core';
import {
  collection,
  collectionGroup,
  deleteDoc,
  doc,
  documentId,
  getDoc,
  getDocs,
  getDocsFromCache,
  getDocsFromServer,
  limit,
  orderBy,
  query,
  runTransaction,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import type { CollectionReference, DocumentReference } from 'firebase/firestore';
import { combineLatest, defer, EMPTY, forkJoin, from, map, Observable, of, switchMap } from 'rxjs';

import { firebaseEntityConverterFactory, removeUndefined } from '../../shared/utils/firebase-entity-converter';
import { TerritoryRepository, TerritoryRepositoryQueryOptions, TerritoryUpdate } from '../territories.repository';
import { Territory } from '../../../models/territory';
import { TerritoryVisitHistory } from '../../../models/territory-visit-history';
import {
  FirebaseTerritoryModel,
  FirebaseTerritoryVisitHistoryModel,
} from '../../../models/firebase/firebase-territory-model';
import { FirebaseDatasource } from './firebase-datasource';
import { collectionData$ } from './firebase-rxjs-interop';
import { FIRESTORE } from './firebase-providers';

/** Converts the Firebase Timestamps to Date objects */
export const convertTerritoryFirebaseTimestampsToDate = (data: FirebaseTerritoryModel): Territory => {
  return {
    ...data,
    lastVisit: data.lastVisit?.toDate(),
    recentHistory: data.recentHistory?.map((h) => ({
      ...h,
      date: h?.date?.toDate(),
    })),
  };
};

/** Converts the Firebase Timestamps to Date objects for FirebaseHistory  */
export const convertTerritoryHistoryFirebaseTimestampsToDate = (
  data: FirebaseTerritoryVisitHistoryModel,
): TerritoryVisitHistory => {
  return {
    ...data,
    date: data?.date.toDate(),
  };
};

@Injectable({
  providedIn: 'root',
})
export class FirebaseTerritoryDatasourceService implements TerritoryRepository, FirebaseDatasource<Territory> {
  static readonly COLLECTION_NAME = 'territories';
  private readonly historySubCollectionName = 'history';
  private readonly territoriesCollection: CollectionReference<Territory>;

  private readonly firestore = inject(FIRESTORE);

  constructor() {
    this.territoriesCollection = collection(
      this.firestore,
      FirebaseTerritoryDatasourceService.COLLECTION_NAME,
    ).withConverter<Territory>(firebaseEntityConverterFactory(convertTerritoryFirebaseTimestampsToDate));
  }

  createDocumentRef(id: string): DocumentReference<Territory> {
    return doc(this.territoriesCollection, id);
  }

  getAllByCongregation(congregationId: string, options?: TerritoryRepositoryQueryOptions): Observable<Territory[]> {
    const q = query(this.territoriesCollection, where('congregationId', '==', congregationId));

    return collectionData$<Territory>(q).pipe(
      // Resolve Territory History
      switchMap((territoriesSnapshot) => {
        if (!options?.getHistory || territoriesSnapshot.length === 0) {
          return of(territoriesSnapshot);
        }

        // Dynamic visit history (up to 1 year back) in ONE collection-group query
        const oneYearAgo = new Date();
        oneYearAgo.setFullYear(oneYearAgo.getFullYear() - 1);
        oneYearAgo.setHours(0, 0, 0, 0);

        const historyGroupQuery = query(
          collectionGroup(this.firestore, this.historySubCollectionName),
          where('congregationId', '==', congregationId),
          where('date', '>=', Timestamp.fromDate(oneYearAgo)),
        ).withConverter<TerritoryVisitHistory>(
          firebaseEntityConverterFactory(convertTerritoryHistoryFirebaseTimestampsToDate),
        );

        return from(getDocs(historyGroupQuery)).pipe(
          map((historySnapshot) => {
            const historyByTerritoryId = new Map<string, TerritoryVisitHistory[]>();

            for (const docSnap of historySnapshot.docs) {
              const data = docSnap.data();
              const territoryId = data.territoryId ?? docSnap.ref.parent?.parent?.id;
              if (territoryId) {
                const list = historyByTerritoryId.get(territoryId) ?? [];
                list.push(data);
                historyByTerritoryId.set(territoryId, list);
              }
            }

            return territoriesSnapshot.map((territory) => ({
              ...territory,
              history: historyByTerritoryId.get(territory.id) ?? [],
            }));
          }),
        );
      }),
    );
  }

  getById(id: string): Observable<Territory | undefined> {
    const territoryDocReference = doc(this.territoriesCollection, `${id}`);

    return from(getDoc(territoryDocReference)).pipe(
      map((territoryDocSnapshot) => {
        return territoryDocSnapshot.data();
      }),
    );
  }

  getAllByCongregationAndCities(congregationId: string, cities: string[]): Observable<Territory[]> {
    const q = query(
      this.territoriesCollection,
      where('congregationId', '==', congregationId),
      where('city', 'in', cities),
    );

    return collectionData$<Territory>(q);
  }

  getAllInIds(ids: string[]) {
    const q = query(this.territoriesCollection, where(documentId(), 'in', ids));

    return from(getDocs(q)).pipe(
      switchMap((territoriesSnapshot) => {
        // Looping through each territory and resolving the history sub collection documents
        const territories$ = territoriesSnapshot.docs.map((ts) => {
          const territory = ts.data();

          const path = `${FirebaseTerritoryDatasourceService.COLLECTION_NAME}/${territory.id}/${this.historySubCollectionName}`;
          const territoryVisitHistoryCollection = collection(this.firestore, path).withConverter<TerritoryVisitHistory>(
            firebaseEntityConverterFactory(convertTerritoryHistoryFirebaseTimestampsToDate),
          );

          return from(getDocs(territoryVisitHistoryCollection)).pipe(
            map((territoryVisitHistorySnapshots) => {
              return {
                ...territory,
                history: territoryVisitHistorySnapshots.docs.map((visitHistorySnapshot) => visitHistorySnapshot.data()),
              };
            }),
          );
        });

        // Combining all territoriesObservables into one array
        return combineLatest(territories$);
      }),
    );
  }

  getByIds(ids: string[]): Observable<Territory[]> {
    return this.getByIdsFromSource(ids, 'server');
  }

  getByIdsFromCache(ids: string[]): Observable<Territory[]> {
    return this.getByIdsFromSource(ids, 'cache');
  }

  /** Firestore `in` queries take at most 10 ids, so the ids are queried in batches. */
  private getByIdsFromSource(ids: string[], source: 'cache' | 'server'): Observable<Territory[]> {
    const batches: string[][] = [];

    for (let i = 0; i < ids.length; i += 10) {
      batches.push(ids.slice(i, i + 10));
    }

    if (!batches.length) {
      return of([]);
    }

    return forkJoin(
      batches.map((batch) => {
        const q = query(this.territoriesCollection, where(documentId(), 'in', batch));
        const batchSnapshot = source === 'cache' ? getDocsFromCache(q) : getDocsFromServer(q);

        return from(batchSnapshot).pipe(map((snapshot) => snapshot.docs.map((ts) => ts.data())));
      }),
    ).pipe(map((batchesResult) => batchesResult.flat()));
  }

  add(territory: Omit<Territory, 'id'>) {
    // History will be a collection in FireStore
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { history, ...territoryWithoutHistory } = {
      ...territory,
    };

    const newTerritoryDocRef = doc(this.territoriesCollection);
    // eslint-disable-next-line @typescript-eslint/ban-ts-comment
    // @ts-ignore
    // Creating a reference to the new document, so we can get the id
    const newTerritory$ = from(setDoc(newTerritoryDocRef, { ...territoryWithoutHistory, id: newTerritoryDocRef.id }));

    return newTerritory$.pipe(
      switchMap(() =>
        from(getDoc(newTerritoryDocRef)).pipe(map((territorySnapshot) => territorySnapshot.data() as Territory)),
      ),
    );
  }

  update(territory: TerritoryUpdate): Observable<void> {
    const territoryDocRef = doc(this.territoriesCollection, `${territory.id}`);
    // History will be a collection in FireStore
    const { history, ...territoryWithoutHistory } = {
      ...territory,
    };

    if (history && history.length) {
      territoryWithoutHistory.recentHistory = [...history].sort((a, b) => a.date.getTime() - b.date.getTime()).slice(-5);
    }

    const territoryCopy = structuredClone(territoryWithoutHistory);
    // FIXME: I don't know why the converter is not getting this on the 'toFirestore'
    removeUndefined(territoryCopy);

    // defer: lazy, so concat/forkJoin/retry can re-subscribe the write.
    return defer(() => from(updateDoc(territoryDocRef, territoryCopy)));
  }

  batchUpdate(territories: Territory[]): Observable<void> {
    if (!territories || territories.length === 0) {
      console.warn('Aborting batch update, ,o territories to update');
    }

    const transactionPromise = runTransaction(this.firestore, async (transaction) => {
      return territories.map((territory) => {
        const territoryDocRef = doc(this.territoriesCollection, `${territory.id}`);

        // FIXME: I don't know why the converter is not getting this on the 'toFirestore'
        const territoryCopy = structuredClone(territory);
        removeUndefined(territoryCopy);

        return transaction.update(territoryDocRef, territoryCopy);
      });
    });

    return from(transactionPromise as unknown as Promise<void>);
  }

  delete(id: string): Observable<void> {
    const deletePromise = deleteDoc(doc(this.territoriesCollection, id));
    return from(deletePromise);
  }

  batchDelete(ids: string[]): Observable<void> {
    if (!ids || ids.length === 0) {
      return of(undefined);
    }

    return defer(() =>
      from(
        (async () => {
          const historySnapshots = await Promise.all(
            ids.map((id) => getDocs(this.getTerritoryHistoryCollection(id))),
          );

          await runTransaction(this.firestore, async (transaction) => {
            for (const snapshot of historySnapshots) {
              for (const historyDoc of snapshot.docs) {
                transaction.delete(historyDoc.ref);
              }
            }

            for (const id of ids) {
              const territoryDocRef = doc(this.territoriesCollection, `${id}`);
              transaction.delete(territoryDocRef);
            }
          });
        })(),
      ),
    );
  }

  getTerritoryVisitHistory(id: string): Observable<TerritoryVisitHistory[]> {
    const territoryHistoryCollection = collection(this.territoriesCollection, `${id}/history`);

    return from(getDocs(territoryHistoryCollection)).pipe(
      map((snapshot) => {
        return snapshot.docs.map((historySnapshot) => {
          const firebaseHistory = historySnapshot.data();

          return {
            ...firebaseHistory,
            date: firebaseHistory['date']?.toDate(),
          } as TerritoryVisitHistory;
        });
      }),
    );
  }

  setVisitHistory(territoryId: string, visitHistory: TerritoryVisitHistory): Observable<void> {
    const territoryVisitHistoryCollection = this.getTerritoryHistoryCollection(territoryId);
    const visitHistoryDocRef = doc(territoryVisitHistoryCollection, visitHistory.id);

    // defer: lazy, so concat/forkJoin/retry can re-subscribe the write.
    return defer(() => from(setDoc(visitHistoryDocRef, visitHistory)));
  }

  getNextPositionIndexForCity(city: string): Observable<number> {
    const lastPositionIndexQuery = query(
      this.territoriesCollection,
      where('city', '==', city),
      orderBy('positionIndex', 'desc'),
      limit(1),
    );

    return from(getDocs(lastPositionIndexQuery)).pipe(
      map((territories) => {
        if (territories.empty) {
          return 0;
        }

        const lastTerritory = territories.docs[0].data();

        return (lastTerritory.positionIndex ?? 0) + 1;
      }),
    );
  }

  /**
   * Deletes a {@link TerritoryVisitHistory} by its ID. This method takes care of deleting the visit in both the
   * <b>history</b> collection and the <b>recentHistory</b> array.
   */
  deleteVisitHistory(territoryId: string, historyId: string): Observable<void> {
    const territoryVisitHistoryCollection = this.getTerritoryHistoryCollection(territoryId);
    const visitHistoryDocRef = doc(territoryVisitHistoryCollection, historyId);

    const deleteHistory$ = from(deleteDoc(visitHistoryDocRef));
    // Since the History is also present in the 'recentHistory' array, we need to manually delete it from there as well
    const deleteRecentHistory$ = this.getById(territoryId).pipe(
      switchMap((territory) => {
        const territoryCopy = structuredClone(territory);

        if (!territoryCopy) {
          return EMPTY;
        }

        return this.update({
          id: territoryCopy.id,
          recentHistory: territoryCopy?.recentHistory?.filter((h) => h.id !== historyId),
        });
      }),
    );

    return forkJoin([deleteRecentHistory$, deleteHistory$]).pipe(map((_) => undefined));
  }

  /** Gets the {@link CollectionReference} of the Territory History sub-collection */
  private getTerritoryHistoryCollection(territoryId: string) {
    const path = `${FirebaseTerritoryDatasourceService.COLLECTION_NAME}/${territoryId}/${this.historySubCollectionName}`;
    return collection(this.firestore, path);
  }
}
