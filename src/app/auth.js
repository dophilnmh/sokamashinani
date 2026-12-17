import { randomUUID } from "node:crypto";
import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import connect from "./utils/db";
import AuthSession from "./models/AuthSession";
import User from "./models/User";
import { USER_ROLES } from "./lib/roles";
import { writeAuditLog } from "./lib/audit";
import { accountCanSignIn } from "./lib/access-policy.mjs";

const SESSION_MAX_AGE = 60 * 60 * 24 * 30;

export const { auth, handlers } = NextAuth({
  secret: process.env.AUTH_SECRET,
  trustHost: true,
  session: {
    strategy: "jwt",
    maxAge: SESSION_MAX_AGE,
  },
  providers: [
    Credentials({
      name: "Credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        if (
          typeof credentials?.email !== "string" ||
          typeof credentials?.password !== "string"
        ) {
          return null;
        }

        await connect();
        const user = await User.findOne({
          email: credentials.email.trim().toLowerCase(),
        }).select("+password");
        if (!user || !Object.values(USER_ROLES).includes(user.role)) return null;
        if (!accountCanSignIn(user)) return null;

        const passwordMatches = await bcrypt.compare(
          credentials.password,
          user.password
        );
        if (!passwordMatches) return null;

        user.lastLoginAt = new Date();
        await user.save();
        await writeAuditLog({
          actorId: user._id,
          actorRole: user.role,
          action: "account.login",
          resourceType: "user",
          resourceId: user._id,
        });

        return {
          id: user._id.toString(),
          email: user.email,
          name: user.name,
          role: user.role,
        };
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      await connect();

      if (user) {
        const sessionId = randomUUID();
        token.id = user.id;
        token.sessionId = sessionId;
        token.role = user.role;
        token.name = user.name;
        token.email = user.email;
        token.accountStatus = "active";
        await AuthSession.create({
          tokenId: sessionId,
          userId: user.id,
          expiresAt: new Date(Date.now() + SESSION_MAX_AGE * 1000),
        });
      } else if (token.id && token.sessionId) {
        const [currentUser, currentSession] = await Promise.all([
          User.findById(token.id).select(
            "name email role accountStatus emailVerifiedAt"
          ),
          AuthSession.exists({
            tokenId: token.sessionId,
            userId: token.id,
            revokedAt: null,
            expiresAt: { $gt: new Date() },
          }),
        ]);

        if (
          !currentUser ||
          currentUser.accountStatus !== "active" ||
          !currentUser.emailVerifiedAt ||
          !currentSession
        ) {
          token.accountStatus = currentUser?.accountStatus || "revoked";
        } else {
          token.name = currentUser.name;
          token.email = currentUser.email;
          token.role = currentUser.role;
          token.accountStatus = currentUser.accountStatus;
        }
      }

      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.id;
        session.user.sessionId = token.sessionId;
        session.user.role = token.role;
        session.user.accountStatus = token.accountStatus;
      }
      return session;
    },
  },
  events: {
    async signOut({ token }) {
      if (!token?.sessionId) return;
      await connect();
      await AuthSession.updateOne(
        { tokenId: token.sessionId, revokedAt: null },
        { $set: { revokedAt: new Date() } }
      );
    },
  },
  pages: {
    signIn: "/login",
  },
});
