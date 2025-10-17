const User = require("../models/User");
const Course = require("../models/Course");
const Lesson = require("../models/Lesson");
const Enrollment = require("../models/Enrollement");
const Review = require("../models/Review");
const Quiz = require("../models/Quiz");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

const JWT_SECRET = process.env.JWT_SECRET || "courses-secret-key";

const resolvers = {
  // ==================== SCALARS ====================
  Date: {
    serialize: (value) => value.toISOString(),
    parseValue: (value) => new Date(value),
  },

  // ==================== QUERIES ====================
  Query: {
    // === USERS ===
    users: async () => {
      return await User.find().select('-password');
    },
    
    user: async (_, { id }) => {
      return await User.findById(id).select('-password');
    },
    
    me: async (_, __, { user }) => {
      if (!user) throw new Error('Not authenticated');
      return await User.findById(user.id).select('-password');
    },
    
    instructors: async () => {
      return await User.find({ role: "instructor" }).select("-password");
    },

    // === COURSES ===
    courses: async (_, { filters = {}, limit = 10, offset = 0 }) => {
      let query = { isPublished: true };

      // Apply filters
      if (filters.category) query.category = filters.category;
      if (filters.level) query.level = filters.level;
      if (filters.isFeatured !== undefined)
        query.isFeatured = filters.isFeatured;
      if (filters.rating) query["rating.average"] = { $gte: filters.rating };

      // Price range
      if (filters.priceRange) {
        query.price = {};
        if (filters.priceRange.min) query.price.$gte = filters.priceRange.min;
        if (filters.priceRange.max) query.price.$lte = filters.priceRange.max;
      }

      // Search
      if (filters.search) {
        query.$or = [
          { title: { $regex: filters.search, $options: "i" } },
          { description: { $regex: filters.search, $options: "i" } },
        ];
      }

      return await Course.find(query)
        .populate("instructor")
        .sort({ createdAt: -1 })
        .limit(limit)
        .skip(offset);
    },

    course: async (_, { id }) => {
      const course = await Course.findById(id)
        .populate("instructor")
        .populate({
          path: "lessons",
          options: { sort: { order: 1 } },
        })
        .populate({
          path: "reviews",
          populate: { path: "student", select: "username profile" },
        });

      if (!course) throw new Error("Course not found");
      return course;
    },

    featuredCourses: async (_, { limit = 6 }) => {
      return await Course.find({
        isPublished: true,
        isFeatured: true,
      })
        .populate("instructor")
        .sort({ "rating.average": -1, studentsCount: -1 })
        .limit(limit);
    },

    myCourses: async (_, __, { user }) => {
      if (!user) throw new Error("Not authenticated");

      const enrollments = await Enrollment.find({ student: user.id }).populate({
        path: "course",
        populate: { path: "instructor" },
      });

      return enrollments.map((enrollment) => enrollment.course);
    },

    instructorCourses: async (_, __, { user }) => {
      if (!user) throw new Error("Not authenticated");
      if (user.role !== "instructor") throw new Error("Not authorized");

      return await Course.find({ instructor: user.id })
        .populate("instructor")
        .sort({ createdAt: -1 });
    },

    // === LESSONS ===
    lesson: async (_, { id }) => {
      const lesson = await Lesson.findById(id)
        .populate("course")
        .populate("quiz");

      if (!lesson) throw new Error("Lesson not found");
      return lesson;
    },

    courseLessons: async (_, { courseId }) => {
      return await Lesson.find({ course: courseId })
        .sort({ order: 1 })
        .populate("quiz");
    },

    // === ENROLLMENTS ===
    myEnrollments: async (_, __, { user }) => {
      if (!user) throw new Error("Not authenticated");

      return await Enrollment.find({ student: user.id })
        .populate({
          path: "course",
          populate: { path: "instructor" },
        })
        .sort({ lastAccessed: -1 });
    },

    enrollment: async (_, { courseId }, { user }) => {
      if (!user) throw new Error("Not authenticated");

      return await Enrollment.findOne({
        student: user.id,
        course: courseId,
      }).populate("course");
    },

    courseEnrollments: async (_, { courseId }, { user }) => {
      if (!user) throw new Error("Not authenticated");

      const course = await Course.findById(courseId);
      if (!course) throw new Error("Course not found");

      // Only course instructor can see enrollments
      if (course.instructor.toString() !== user.id) {
        throw new Error("Not authorized");
      }

      return await Enrollment.find({ course: courseId }).populate(
        "student",
        "username email profile"
      );
    },

    // === REVIEWS ===
    courseReviews: async (_, { courseId }) => {
      return await Review.find({ course: courseId })
        .populate("student", "username profile")
        .sort({ createdAt: -1 });
    },

    myReviews: async (_, __, { user }) => {
      if (!user) throw new Error("Not authenticated");

      return await Review.find({ student: user.id })
        .populate("course", "title instructor")
        .sort({ createdAt: -1 });
    },

    // === ANALYTICS ===
    instructorStats: async (_, __, { user }) => {
      if (!user) throw new Error("Not authenticated");
      if (user.role !== "instructor") throw new Error("Not authorized");

      const courses = await Course.find({ instructor: user.id });
      const enrollments = await Enrollment.find({
        course: { $in: courses.map((c) => c._id) },
      });

      const totalRevenue = enrollments.reduce((sum, enrollment) => {
        const course = courses.find(
          (c) => c._id.toString() === enrollment.course.toString()
        );
        return sum + (course?.price || 0);
      }, 0);

      const averageRating =
        courses.length > 0
          ? courses.reduce((sum, course) => sum + course.rating.average, 0) /
            courses.length
          : 0;

      return {
        totalCourses: courses.length,
        totalStudents: enrollments.length,
        totalRevenue,
        averageRating,
      };
    },
  },

  // ==================== MUTATIONS ====================
  Mutation: {
    // === AUTHENTICATION ===
    register: async (_, { input }) => {
      const { username, email, password } = input;
      
      const existingUser = await User.findOne({
        $or: [{ email }, { username }]
      });
      
      if (existingUser) {
        throw new Error('User already exists with this email or username');
      }
      
      const user = await User.create({
        username,
        email,
        password
      });
      
      const token = jwt.sign({ id: user.id, email: user.email }, JWT_SECRET, { expiresIn: '7d' });

      return {
        token,
        user: {
          id: user.id,
          username: user.username,
          email: user.email,
          createdAt: user.createdAt
        }
      };
    },
    
    login: async (_, { email, password }) => {
      const user = await User.findOne({ email }).select('+password');
      
      if (!user || !(await bcrypt.compare(password, user.password))) {
        throw new Error('Invalid email or password');
      }
      
      const token = jwt.sign(
        { id: user.id, email: user.email },
        JWT_SECRET,
        { expiresIn: '7d' }
      );
      
      return {
        token,
        user: {
          id: user.id,
          username: user.username,
          email: user.email,
          createdAt: user.createdAt
        }
      };
    },

    // === USER PROFILE ===
    updateProfile: async (_, { input }, { user }) => {
      if (!user) throw new Error("Not authenticated");

      const updatedUser = await User.findByIdAndUpdate(
        user.id,
        { profile: input, updatedAt: new Date() },
        { new: true, runValidators: true }
      ).select('-password');

      return updatedUser;
    },

    // === COURSES ===
    createCourse: async (_, { input }, { user }) => {
      if (!user) throw new Error("Not authenticated");
      if (user.role !== "instructor")
        throw new Error("Only instructors can create courses");

      const course = await Course.create({
        ...input,
        instructor: user.id,
      });

      return await Course.findById(course.id).populate("instructor");
    },

    updateCourse: async (_, { id, input }, { user }) => {
      if (!user) throw new Error("Not authenticated");

      const course = await Course.findById(id);
      if (!course) throw new Error("Course not found");

      // Check if user is the course instructor
      if (course.instructor.toString() !== user.id) {
        throw new Error("Not authorized to update this course");
      }

      const updatedCourse = await Course.findByIdAndUpdate(
        id,
        { ...input, updatedAt: new Date() },
        { new: true, runValidators: true }
      ).populate("instructor");

      return updatedCourse;
    },

    publishCourse: async (_, { id }, { user }) => {
      if (!user) throw new Error("Not authenticated");

      const course = await Course.findById(id);
      if (!course) throw new Error("Course not found");

      if (course.instructor.toString() !== user.id) {
        throw new Error("Not authorized to publish this course");
      }

      // Check if course has at least one lesson
      const lessonCount = await Lesson.countDocuments({ course: id });
      if (lessonCount === 0) {
        throw new Error("Course must have at least one lesson to be published");
      }

      const updatedCourse = await Course.findByIdAndUpdate(
        id,
        { isPublished: true, updatedAt: new Date() },
        { new: true }
      ).populate("instructor");

      return updatedCourse;
    },

    unpublishCourse: async (_, { id }, { user }) => {
      if (!user) throw new Error("Not authenticated");

      const course = await Course.findById(id);
      if (!course) throw new Error("Course not found");

      if (course.instructor.toString() !== user.id) {
        throw new Error("Not authorized to unpublish this course");
      }

      const updatedCourse = await Course.findByIdAndUpdate(
        id,
        { isPublished: false, updatedAt: new Date() },
        { new: true }
      ).populate("instructor");

      return updatedCourse;
    },

    // === LESSONS ===
    createLesson: async (_, { input }, { user }) => {
      if (!user) throw new Error("Not authenticated");

      const { courseId, ...lessonData } = input;

      // Verify course exists and user is instructor
      const course = await Course.findById(courseId);
      if (!course) throw new Error("Course not found");

      if (course.instructor.toString() !== user.id) {
        throw new Error("Not authorized to add lessons to this course");
      }

      const lesson = await Lesson.create({
        ...lessonData,
        course: courseId,
      });

      // Update course duration
      await Course.findByIdAndUpdate(courseId, {
        duration: await calculateCourseDuration(courseId),
      });

      return await Lesson.findById(lesson.id).populate("course");
    },

    updateLesson: async (_, { id, input }, { user }) => {
      if (!user) throw new Error("Not authenticated");

      const lesson = await Lesson.findById(id).populate("course");
      if (!lesson) throw new Error("Lesson not found");

      if (lesson.course.instructor.toString() !== user.id) {
        throw new Error("Not authorized to update this lesson");
      }

      const { courseId, ...updateData } = input;

      const updatedLesson = await Lesson.findByIdAndUpdate(id, updateData, {
        new: true,
        runValidators: true,
      }).populate("course");

      // Update course duration if lesson duration changed
      if (input.duration) {
        await Course.findByIdAndUpdate(lesson.course._id, {
          duration: await calculateCourseDuration(lesson.course._id),
        });
      }

      return updatedLesson;
    },

    reorderLessons: async (_, { courseId, lessonIds }, { user }) => {
      if (!user) throw new Error("Not authenticated");

      const course = await Course.findById(courseId);
      if (!course) throw new Error("Course not found");

      if (course.instructor.toString() !== user.id) {
        throw new Error("Not authorized to reorder lessons");
      }

      // Update order for each lesson
      const updatePromises = lessonIds.map((lessonId, index) =>
        Lesson.findByIdAndUpdate(lessonId, { order: index + 1 })
      );

      await Promise.all(updatePromises);

      return await Lesson.find({ course: courseId })
        .sort({ order: 1 })
        .populate("course");
    },

    // === ENROLLMENTS ===
    enrollInCourse: async (_, { courseId }, { user }) => {
      if (!user) throw new Error("Not authenticated");

      const course = await Course.findById(courseId);
      if (!course) throw new Error("Course not found");

      if (!course.isPublished) {
        throw new Error("Course is not published");
      }

      // Check if already enrolled
      const existingEnrollment = await Enrollment.findOne({
        student: user.id,
        course: courseId,
      });

      if (existingEnrollment) {
        throw new Error("Already enrolled in this course");
      }

      // Create enrollment
      const enrollment = await Enrollment.create({
        student: user.id,
        course: courseId,
      });

      // Update course students count
      await Course.findByIdAndUpdate(courseId, {
        $inc: { studentsCount: 1 },
      });

      const populatedEnrollment = await Enrollment.findById(enrollment.id)
        .populate("student")
        .populate({
          path: "course",
          populate: { path: "instructor" },
        });

      return {
        enrollment: populatedEnrollment,
        message: "Successfully enrolled in course",
      };
    },

    updateProgress: async (_, { lessonId, completed }, { user }) => {
      if (!user) throw new Error("Not authenticated");

      const lesson = await Lesson.findById(lessonId).populate("course");
      if (!lesson) throw new Error("Lesson not found");

      // Find enrollment
      const enrollment = await Enrollment.findOne({
        student: user.id,
        course: lesson.course._id,
      });

      if (!enrollment) {
        throw new Error("Not enrolled in this course");
      }

      // Calculate new progress (simplified - each lesson contributes equally)
      const totalLessons = await Lesson.countDocuments({
        course: lesson.course._id,
      });
      const progressPerLesson = 100 / totalLessons;

      let newProgress = enrollment.progress;

      if (completed && enrollment.progress < 100) {
        newProgress = Math.min(100, enrollment.progress + progressPerLesson);
      }

      const updatedEnrollment = await Enrollment.findByIdAndUpdate(
        enrollment.id,
        {
          progress: newProgress,
          lastAccessed: new Date(),
          ...(newProgress === 100 && !enrollment.completedAt
            ? { completedAt: new Date(), certificateIssued: true }
            : {}),
        },
        { new: true }
      ).populate("course");

      return {
        enrollment: updatedEnrollment,
        progress: newProgress,
      };
    },

    completeCourse: async (_, { courseId }, { user }) => {
      if (!user) throw new Error("Not authenticated");

      const enrollment = await Enrollment.findOne({
        student: user.id,
        course: courseId,
      });

      if (!enrollment) {
        throw new Error("Not enrolled in this course");
      }

      const updatedEnrollment = await Enrollment.findByIdAndUpdate(
        enrollment.id,
        {
          progress: 100,
          completedAt: new Date(),
          certificateIssued: true,
          lastAccessed: new Date(),
        },
        { new: true }
      ).populate("course");

      return updatedEnrollment;
    },

    // === REVIEWS ===
    createReview: async (_, { input }, { user }) => {
      if (!user) throw new Error("Not authenticated");

      const { courseId, rating, comment } = input;

      // Check if enrolled and completed the course
      const enrollment = await Enrollment.findOne({
        student: user.id,
        course: courseId,
        progress: 100,
      });

      if (!enrollment) {
        throw new Error("You must complete the course before reviewing");
      }

      // Check if already reviewed
      const existingReview = await Review.findOne({
        student: user.id,
        course: courseId,
      });

      if (existingReview) {
        throw new Error("You have already reviewed this course");
      }

      const review = await Review.create({
        rating,
        comment,
        student: user.id,
        course: courseId,
      });

      // Update course rating
      await updateCourseRating(courseId);

      return await Review.findById(review.id)
        .populate("student", "username profile")
        .populate("course");
    },

    updateReview: async (_, { id, rating, comment }, { user }) => {
      if (!user) throw new Error("Not authenticated");

      const review = await Review.findById(id);
      if (!review) throw new Error("Review not found");

      if (review.student.toString() !== user.id) {
        throw new Error("Not authorized to update this review");
      }

      const updateData = {};
      if (rating !== undefined) updateData.rating = rating;
      if (comment !== undefined) updateData.comment = comment;

      const updatedReview = await Review.findByIdAndUpdate(id, updateData, {
        new: true,
        runValidators: true,
      })
        .populate("student", "username profile")
        .populate("course");

      // Update course rating
      await updateCourseRating(updatedReview.course._id);

      return updatedReview;
    },

    deleteReview: async (_, { id }, { user }) => {
      if (!user) throw new Error("Not authenticated");

      const review = await Review.findById(id);
      if (!review) throw new Error("Review not found");

      if (review.student.toString() !== user.id) {
        throw new Error("Not authorized to delete this review");
      }

      const courseId = review.course;

      await Review.findByIdAndDelete(id);

      // Update course rating
      await updateCourseRating(courseId);

      return true;
    },

    // === QUIZZES ===
    submitQuiz: async (_, { quizId, answers }, { user }) => {
      if (!user) throw new Error("Not authenticated");

      const quiz = await Quiz.findById(quizId).populate("lesson");
      if (!quiz) throw new Error("Quiz not found");

      // Check if user is enrolled in the course
      const enrollment = await Enrollment.findOne({
        student: user.id,
        course: quiz.lesson.course,
      });

      if (!enrollment) {
        throw new Error("Not enrolled in this course");
      }

      // Calculate score
      let totalPoints = 0;
      let earnedPoints = 0;

      const answerResults = answers.map((answer) => {
        const question = quiz.questions.id(answer.questionId);
        if (!question)
          throw new Error(`Question ${answer.questionId} not found`);

        let isCorrect = false;
        let pointsEarned = 0;

        if (question.type === "multiple_choice") {
          const selectedOption = question.options.find(
            (opt) => opt.text === answer.answer
          );
          isCorrect = selectedOption ? selectedOption.isCorrect : false;
        } else if (question.type === "true_false") {
          isCorrect =
            answer.answer.toLowerCase() ===
            question.correctAnswer.toLowerCase();
        } else if (question.type === "short_answer") {
          isCorrect = answer.answer
            .toLowerCase()
            .includes(question.correctAnswer.toLowerCase());
        }

        if (isCorrect) {
          pointsEarned = question.points;
          earnedPoints += pointsEarned;
        }

        totalPoints += question.points;

        return {
          questionId: answer.questionId,
          answer: answer.answer,
          isCorrect,
          pointsEarned,
        };
      });

      const score = totalPoints > 0 ? (earnedPoints / totalPoints) * 100 : 0;
      const passed = score >= quiz.passingScore;

      // For now, we'll just return the result without saving to database
      // In a real app, you'd save this to a QuizResult model

      return {
        id: `temp-${Date.now()}`,
        quiz,
        student: { id: user.id, username: user.username },
        score,
        totalPoints,
        passed,
        answers: answerResults,
        completedAt: new Date(),
      };
    },
  },

  // ==================== FIELD RESOLVERS ====================
  User: {
    enrollments: async (parent) => {
      return await Enrollment.find({ student: parent.id }).populate("course");
    },

    courses: async (parent) => {
      if (parent.role === "instructor") {
        return await Course.find({ instructor: parent.id });
      }
      return [];
    },
  },

  Course: {
    instructor: async (parent) => {
      return await User.findById(parent.instructor).select("-password");
    },

    lessons: async (parent) => {
      return await Lesson.find({ course: parent.id })
        .sort({ order: 1 })
        .populate("quiz");
    },

    enrollments: async (parent) => {
      return await Enrollment.find({ course: parent.id }).populate(
        "student",
        "username profile"
      );
    },

    reviews: async (parent) => {
      return await Review.find({ course: parent.id })
        .populate("student", "username profile")
        .sort({ createdAt: -1 });
    },

    rating: (parent) => {
      return {
        average: parent.rating?.average || 0,
        count: parent.rating?.count || 0,
      };
    },
  },

  Lesson: {
    course: async (parent) => {
      return await Course.findById(parent.course).populate("instructor");
    },

    quiz: async (parent) => {
      if (!parent.quiz) return null;
      return await Quiz.findById(parent.quiz);
    },
  },

  Enrollment: {
    student: async (parent) => {
      return await User.findById(parent.student).select("-password");
    },

    course: async (parent) => {
      return await Course.findById(parent.course).populate("instructor");
    },

    isCompleted: (parent) => parent.progress === 100,
  },

  Review: {
    student: async (parent) => {
      return await User.findById(parent.student).select("username profile");
    },

    course: async (parent) => {
      return await Course.findById(parent.course);
    },
  },

  Quiz: {
    lesson: async (parent) => {
      return await Lesson.findById(parent.lesson).populate("course");
    },

    totalPoints: (parent) => {
      return parent.questions.reduce(
        (total, question) => total + question.points,
        0
      );
    },
  },
};

// ==================== HELPER FUNCTIONS ====================
async function calculateCourseDuration(courseId) {
  const lessons = await Lesson.find({ course: courseId });
  return (
    lessons.reduce((total, lesson) => total + (lesson.duration || 0), 0) / 60
  ); // Convert to hours
}

async function updateCourseRating(courseId) {
  const reviews = await Review.find({ course: courseId });

  if (reviews.length === 0) {
    await Course.findByIdAndUpdate(courseId, {
      "rating.average": 0,
      "rating.count": 0,
    });
    return;
  }

  const average =
    reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length;

  await Course.findByIdAndUpdate(courseId, {
    "rating.average": Math.round(average * 10) / 10, // Round to 1 decimal
    "rating.count": reviews.length,
  });
}

module.exports = resolvers;