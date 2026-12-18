import mongoose from "mongoose";

const connect = async () => {
  if (mongoose.connection.readyState === 2) {
    await mongoose.connection.asPromise();
  }

  const databaseName = process.env.LOCALSCORE_DATABASE_NAME || "localscore";
  if (
    mongoose.connection.readyState === 1 &&
    mongoose.connection.db?.databaseName === databaseName
  ) {
    return;
  }
  if (mongoose.connection.readyState === 1) {
    await mongoose.disconnect();
  }

  try {
    const mongoURI =
      process.env.LOCALSCORE_MONGODB_URI ||
      process.env.MONGODB_URI ||
      process.env.MONGODB_URL;

    if (!mongoURI) {
      throw new Error(
        "MongoDB URI is not defined. Set LOCALSCORE_MONGODB_URI or MONGODB_URI."
      );
    }

    await mongoose.connect(mongoURI, { dbName: databaseName });
    console.log("MongoDB connection established.");
  } catch (error) {
    console.error("MongoDB connection error:", error.message);
    throw new Error("Unable to connect to the Sokamashinani database.", {
      cause: error,
    });
  }
};

export default connect;
