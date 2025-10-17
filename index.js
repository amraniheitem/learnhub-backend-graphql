const express = require('express');
const { ApolloServer } = require('apollo-server-express');
const jwt = require('jsonwebtoken');
const { makeExecutableSchema } = require('@graphql-tools/schema');
const { applyMiddleware } = require('graphql-middleware');
const { shield, rule, allow } = require('graphql-shield');
const mongoose = require('mongoose');
const typeDefs = require('./schema/typeDefs');
const resolvers = require('./schema/resolvers');

const JWT_SECRET = process.env.JWT_SECRET || 'online-courses-super-secret-key-2024';

// Connexion MongoDB
const connectDB = async () => {
  try {
    await mongoose.connect('mongodb+srv://amraniheitem_db_user:ILi08xGaQU8cc2lg@cluster0.eqv5tmb.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0');
    console.log('✅ MongoDB Connected');
  } catch (error) {
    console.error('❌ Database connection error:', error);
    process.exit(1);
  }
};

// Vérification token
const getUserFromToken = (token) => {
  try {
    if (token) {
      const decoded = jwt.verify(token.replace('Bearer ', ''), JWT_SECRET);
      return decoded;
    }
    return null;
  } catch (err) {
    console.error('Invalid token');
    return null;
  }
};

// Règles permissions
const isAuthenticated = rule()((parent, args, context) => {
  return !!context.user;
});

const isInstructor = rule()((parent, args, context) => {
  return context.user && context.user.role === 'instructor';
});

// CORRECTION : Autoriser explicitement les mutations d'authentification
const permissions = shield({
  Query: {
    users: allow,
    user: allow,
    instructors: allow,
    courses: allow,
    course: allow,
    featuredCourses: allow,
    courseReviews: allow,
    me: isAuthenticated,
    myCourses: isAuthenticated,
    instructorCourses: isAuthenticated,
    myEnrollments: isAuthenticated,
    instructorStats: isInstructor,
    courseEnrollments: isInstructor,
    lesson: allow,
    courseLessons: allow,
    myReviews: isAuthenticated,
  },
  Mutation: {
    // CORRECTION : Autoriser register et login sans authentification
    register: allow,
    login: allow,
    
    // Les autres mutations nécessitent une authentification
    updateProfile: isAuthenticated,
    createCourse: isInstructor,
    updateCourse: isInstructor,
    publishCourse: isInstructor,
    unpublishCourse: isInstructor,
    createLesson: isInstructor,
    updateLesson: isInstructor,
    reorderLessons: isInstructor,
    enrollInCourse: isAuthenticated,
    updateProgress: isAuthenticated,
    completeCourse: isAuthenticated,
    createReview: isAuthenticated,
    updateReview: isAuthenticated,
    deleteReview: isAuthenticated,
    submitQuiz: isAuthenticated,
  }
}, {
  // Option importante : permettre les erreurs
  allowExternalErrors: true
});

const startServer = async () => {
  await connectDB();
  const app = express();

  const schema = applyMiddleware(
    makeExecutableSchema({ typeDefs, resolvers }),
    permissions
  );

  const server = new ApolloServer({
    schema,
    context: ({ req }) => {
      const token = req.headers.authorization || '';
      const user = getUserFromToken(token);
      return { user };
    },
    // CORRECTION : Désactiver temporairement les permissions pour debug
    // introspection: true,
    // playground: true,
  });

  await server.start();
  server.applyMiddleware({ app });

  const PORT = process.env.PORT || 4000;
  app.listen(PORT, () => {
    console.log(`🚀 Server ready at http://localhost:${PORT}${server.graphqlPath}`);
  });
};

startServer().catch(console.error);