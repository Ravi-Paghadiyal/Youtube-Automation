import NextAuth from 'next-auth';
import Credentials from 'next-auth/providers/credentials';
import { hashPassword, prisma, verifyPassword } from '@autopost/db';
import { z } from 'zod';

const credentialsSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export const { handlers, auth, signIn, signOut } = NextAuth({
  trustHost: true,
  session: {
    strategy: 'jwt',
  },
  pages: {
    signIn: '/login',
  },
  providers: [
    Credentials({
      name: 'Admin Login',
      credentials: {
        email: { label: 'Email', type: 'email' },
        password: { label: 'Password', type: 'password' },
      },
      async authorize(rawCredentials) {
        const parsed = credentialsSchema.safeParse(rawCredentials);
        if (!parsed.success) return null;

        const email = parsed.data.email.trim().toLowerCase();
        const password = parsed.data.password;

        let user = await prisma.user.findUnique({ where: { email } });

        // Bootstrap single admin user on first login if users table is empty and matches .env
        if (!user) {
          const totalUsers = await prisma.user.count();
          const envEmail = (process.env.ADMIN_EMAIL ?? '').trim().toLowerCase();
          const envPassword = process.env.ADMIN_PASSWORD ?? '';
          if (
            totalUsers === 0 &&
            envEmail &&
            envPassword &&
            email === envEmail &&
            password === envPassword
          ) {
            user = await prisma.user.create({
              data: {
                email,
                name: 'Admin',
                passwordHash: hashPassword(password),
                role: 'admin',
              },
            });
          }
        }

        if (!user) return null;
        if (!verifyPassword(password, user.passwordHash)) return null;

        return {
          id: user.id,
          email: user.email,
          name: user.name,
        };
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.sub = user.id;
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user && token.sub) {
        session.user.id = token.sub;
      }
      return session;
    },
  },
});
