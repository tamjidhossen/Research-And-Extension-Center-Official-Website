// Runs only when the MongoDB volume is created for the first time (empty
// database). Creates the account the backend uses: read/write on RECDB only,
// no admin rights. On an existing database, create it by hand (see
// deploy/README.md, "Database accounts").
const user = process.env.MONGO_APP_USERNAME;
const pwd = process.env.MONGO_APP_PASSWORD;
if (!user || !pwd) {
    throw new Error("MONGO_APP_USERNAME and MONGO_APP_PASSWORD must be set");
}
db.getSiblingDB("RECDB").createUser({
    user,
    pwd,
    roles: [{ role: "readWrite", db: "RECDB" }],
});
