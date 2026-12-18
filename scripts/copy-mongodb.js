#!/usr/bin/env node

// Copy every collection's documents, collection options, and indexes between
// the databases named in MONGO_URI and MONGODB_URI_NEW.
//
// By default, existing destination collections are left untouched and cause
// the copy to stop. Pass --replace to drop and recreate matching collections.

require("dotenv").config({ path: require("node:path").resolve(__dirname, "..", ".env") });
const { MongoClient } = require("mongodb");

const BATCH_SIZE = 500;
const replaceExisting = process.argv.includes("--replace");

function databaseFromUri(uri, variableName) {
  if (!uri) throw new Error(`Missing ${variableName} in .env`);

  let parsed;
  try {
    parsed = new URL(uri);
  } catch {
    throw new Error(`${variableName} is not a valid MongoDB connection URI`);
  }

  const databaseName = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
  if (!databaseName) {
    throw new Error(`${variableName} must include a database name in its URI path`);
  }
  return databaseName;
}

function copyableCollectionOptions(options = {}) {
  // These fields are metadata or server-generated values, not create options.
  const { uuid, ...createOptions } = options;
  return createOptions;
}

async function copyIndexes(sourceCollection, destinationCollection) {
  const indexes = await sourceCollection.listIndexes().toArray();
  const indexesToCreate = indexes
    .filter((index) => index.name !== "_id_")
    .map(({ v, ns, background, ...index }) => index);

  if (indexesToCreate.length) {
    await destinationCollection.createIndexes(indexesToCreate);
  }
}

async function copyDocuments(sourceCollection, destinationCollection) {
  const cursor = sourceCollection.find({});
  let batch = [];
  let copied = 0;

  try {
    for await (const document of cursor) {
      batch.push(document);
      if (batch.length === BATCH_SIZE) {
        await destinationCollection.insertMany(batch, { ordered: true });
        copied += batch.length;
        batch = [];
      }
    }

    if (batch.length) {
      await destinationCollection.insertMany(batch, { ordered: true });
      copied += batch.length;
    }
  } finally {
    await cursor.close();
  }

  return copied;
}

async function main() {
  const sourceUri = process.env.MONGO_URI;
  const destinationUri = process.env.MONGODB_URI_NEW;
  const sourceDbName = databaseFromUri(sourceUri, "MONGO_URI");
  const destinationDbName = databaseFromUri(destinationUri, "MONGODB_URI_NEW");

  const sourceAddress = new URL(sourceUri);
  const destinationAddress = new URL(destinationUri);
  if (
    sourceAddress.hostname === destinationAddress.hostname &&
    sourceDbName === destinationDbName
  ) {
    throw new Error("Source and destination connection URIs are identical; refusing to copy.");
  }

  const sourceClient = new MongoClient(sourceUri);
  const destinationClient = new MongoClient(destinationUri);

  try {
    await Promise.all([sourceClient.connect(), destinationClient.connect()]);
    const sourceDb = sourceClient.db(sourceDbName);
    const destinationDb = destinationClient.db(destinationDbName);
    const sourceCollections = await sourceDb.listCollections({}, { nameOnly: false }).toArray();
    const destinationNames = new Set(
      (await destinationDb.listCollections({}, { nameOnly: true }).toArray()).map(({ name }) => name),
    );

    const copyableCollections = sourceCollections.filter((info) => info.type === "collection");
    const existing = copyableCollections.filter((info) => destinationNames.has(info.name));

    if (existing.length && !replaceExisting) {
      throw new Error(
        `Destination already has ${existing.length} matching collection(s): ${existing
          .map(({ name }) => name)
          .join(", ")}. Rerun with --replace to drop and recreate those collections.`,
      );
    }

    console.log(
      `Copying ${copyableCollections.length} collections from ${sourceDbName} to ${destinationDbName}.`,
    );
    if (sourceCollections.some((info) => info.type === "view")) {
      console.log("Views are skipped; only collections and their documents are copied.");
    }

    for (const info of copyableCollections) {
      const { name, options = {} } = info;
      if (destinationNames.has(name)) {
        await destinationDb.collection(name).drop();
      }

      await destinationDb.createCollection(name, copyableCollectionOptions(options));
      const sourceCollection = sourceDb.collection(name);
      const destinationCollection = destinationDb.collection(name);
      const count = await copyDocuments(sourceCollection, destinationCollection);
      await copyIndexes(sourceCollection, destinationCollection);
      console.log(`Copied ${name}: ${count} document(s).`);
    }

    console.log("MongoDB copy completed.");
  } finally {
    await Promise.allSettled([sourceClient.close(), destinationClient.close()]);
  }
}

main().catch((error) => {
  console.error(`MongoDB copy failed: ${error.message}`);
  process.exitCode = 1;
});
