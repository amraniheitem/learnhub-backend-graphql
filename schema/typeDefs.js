const { gql } = require("apollo-server-express");

const typeDefs = gql`
  # ===== SCALARS =====
  scalar Date

  # ===== ENUMS =====
  enum UserRole {
    student
    instructor
    admin
  }

  enum CourseLevel {
    beginner
    intermediate
    advanced
  }

  enum CourseCategory {
    programming
    design
    business
    marketing
    photography
    music
    health
    language
  }

  enum QuestionType {
    multiple_choice
    true_false
    short_answer
  }

  # ===== TYPES =====
  type User {
    id: ID!
    username: String!
    email: String!
    role: UserRole!
    profile: UserProfile
    isVerified: Boolean!
    enrollments: [Enrollment!]!
    courses: [Course!]!
    createdAt: Date!
    updatedAt: Date!
  }

  type UserProfile {
    firstName: String
    lastName: String
    bio: String
    avatar: String
    website: String
  }

  type InstructorStats {
    totalCourses: Int!
    totalStudents: Int!
    totalRevenue: Float!
    averageRating: Float!
  }

  type Course {
    id: ID!
    title: String!
    description: String!
    shortDescription: String
    instructor: User!
    category: CourseCategory!
    level: CourseLevel!
    price: Float!
    currency: String!
    thumbnail: String
    promotionalVideo: String
    objectives: [String!]!
    requirements: [String!]!
    targetAudience: [String!]!
    isPublished: Boolean!
    isFeatured: Boolean!
    language: String!
    duration: Float!
    rating: CourseRating!
    studentsCount: Int!
    lessons: [Lesson!]!
    enrollments: [Enrollment!]!
    reviews: [Review!]!
    createdAt: Date!
    updatedAt: Date!
  }

  type CourseRating {
    average: Float!
    count: Int!
  }

  type Lesson {
    id: ID!
    title: String!
    description: String
    content: String!
    videoUrl: String
    duration: Float!
    order: Int!
    course: Course!
    isFree: Boolean!
    resources: [Resource!]!
    quiz: Quiz
    createdAt: Date!
    updatedAt: Date!
  }

  type Resource {
    name: String!
    url: String!
    type: String!
  }

  type Enrollment {
    id: ID!
    student: User!
    course: Course!
    enrolledAt: Date!
    progress: Float!
    completedAt: Date
    lastAccessed: Date!
    certificateIssued: Boolean!
    certificateUrl: String
    isCompleted: Boolean!
  }

  type Review {
    id: ID!
    rating: Int!
    comment: String
    student: User!
    course: Course!
    isVerified: Boolean!
    createdAt: Date!
    updatedAt: Date!
  }

  type Quiz {
    id: ID!
    title: String!
    description: String
    lesson: Lesson!
    questions: [Question!]!
    timeLimit: Float!
    passingScore: Float!
    maxAttempts: Int!
    totalPoints: Int!
    isPublished: Boolean!
    createdAt: Date!
    updatedAt: Date!
  }

  type Question {
    id: ID!
    question: String!
    type: QuestionType!
    options: [Option!]
    correctAnswer: String
    points: Int!
    explanation: String
  }

  type Option {
    text: String!
    isCorrect: Boolean!
  }

  type QuizResult {
    id: ID!
    quiz: Quiz!
    student: User!
    score: Float!
    totalPoints: Int!
    passed: Boolean!
    answers: [Answer!]!
    completedAt: Date!
  }

  type Answer {
    questionId: ID!
    answer: String!
    isCorrect: Boolean!
    pointsEarned: Int!
  }

  # ===== INPUTS =====
  input CreateUserInput {
    username: String!
    email: String!
    password: String!
  }

  input UserProfileInput {
    firstName: String
    lastName: String
    bio: String
    avatar: String
    website: String
  }

  input CreateCourseInput {
    title: String!
    description: String!
    shortDescription: String
    category: CourseCategory!
    level: CourseLevel!
    price: Float!
    objectives: [String!]!
    requirements: [String!]!
    targetAudience: [String!]!
    language: String
  }

  input UpdateCourseInput {
    title: String
    description: String
    shortDescription: String
    category: CourseCategory
    level: CourseLevel
    price: Float
    objectives: [String!]
    requirements: [String!]
    targetAudience: [String!]
    language: String
    isPublished: Boolean
    isFeatured: Boolean
  }

  input CreateLessonInput {
    title: String!
    description: String
    content: String!
    videoUrl: String
    duration: Float!
    order: Int!
    courseId: ID!
    isFree: Boolean
  }

  input CreateReviewInput {
    rating: Int!
    comment: String
    courseId: ID!
  }

  input CourseFilters {
    category: CourseCategory
    level: CourseLevel
    priceRange: PriceRangeInput
    rating: Float
    isFeatured: Boolean
    search: String
  }

  input PriceRangeInput {
    min: Float
    max: Float
  }

  # ===== RESPONSES =====
  type AuthPayload {
    token: String!
    user: User!
  }

  type EnrollmentPayload {
    enrollment: Enrollment!
    message: String!
  }

  type ProgressUpdatePayload {
    enrollment: Enrollment!
    progress: Float!
  }

  # ===== QUERIES =====
  type Query {
    # Users
    users: [User!]!
    user(id: ID!): User
    me: User
    instructors: [User!]!

    # Courses
    courses(filters: CourseFilters, limit: Int, offset: Int): [Course!]!
    course(id: ID!): Course
    featuredCourses(limit: Int): [Course!]!
    myCourses: [Course!]!
    instructorCourses: [Course!]!

    # Lessons
    lesson(id: ID!): Lesson
    courseLessons(courseId: ID!): [Lesson!]!

    # Enrollments
    myEnrollments: [Enrollment!]!
    enrollment(courseId: ID!): Enrollment
    courseEnrollments(courseId: ID!): [Enrollment!]!

    # Reviews
    courseReviews(courseId: ID!): [Review!]!
    myReviews: [Review!]!

    # Analytics (for instructors)
    instructorStats: InstructorStats!
  }

  # ===== MUTATIONS =====
  type Mutation {
    # Authentication
    register(input: CreateUserInput!): AuthPayload!
    login(email: String!, password: String!): AuthPayload!

    # User Profile
    updateProfile(input: UserProfileInput!): User!

    # Courses
    createCourse(input: CreateCourseInput!): Course!
    updateCourse(id: ID!, input: UpdateCourseInput!): Course!
    publishCourse(id: ID!): Course!
    unpublishCourse(id: ID!): Course!

    # Lessons
    createLesson(input: CreateLessonInput!): Lesson!
    updateLesson(id: ID!, input: CreateLessonInput!): Lesson!
    reorderLessons(courseId: ID!, lessonIds: [ID!]!): [Lesson!]!

    # Enrollments
    enrollInCourse(courseId: ID!): EnrollmentPayload!
    updateProgress(lessonId: ID!, completed: Boolean!): ProgressUpdatePayload!
    completeCourse(courseId: ID!): Enrollment!

    # Reviews
    createReview(input: CreateReviewInput!): Review!
    updateReview(id: ID!, rating: Int, comment: String): Review!
    deleteReview(id: ID!): Boolean!

    # Quizzes
    submitQuiz(quizId: ID!, answers: [AnswerInput!]!): QuizResult!
  }

  input AnswerInput {
    questionId: ID!
    answer: String!
  }
`;

module.exports = typeDefs;