const mongoose = require('mongoose');

const courseSchema = new mongoose.Schema({
  title: {
    type: String,
    required: [true, 'Course title is required'],
    trim: true,
    maxlength: [100, 'Title cannot exceed 100 characters']
  },
  description: {
    type: String,
    required: [true, 'Course description is required'],
    maxlength: [1000, 'Description cannot exceed 1000 characters']
  },
  shortDescription: {
    type: String,
    maxlength: [200, 'Short description cannot exceed 200 characters']
  },
  instructor: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: [true, 'Course instructor is required']
  },
  category: {
    type: String,
    required: [true, 'Course category is required'],
    enum: [
      'programming', 'design', 'business', 'marketing', 
      'photography', 'music', 'health', 'language'
    ]
  },
  level: {
    type: String,
    enum: ['beginner', 'intermediate', 'advanced'],
    default: 'beginner'
  },
  price: {
    type: Number,
    required: [true, 'Course price is required'],
    min: [0, 'Price cannot be negative']
  },
  currency: {
    type: String,
    default: 'USD'
  },
  thumbnail: {
    type: String,
    default: null
  },
  promotionalVideo: {
    type: String,
    default: null
  },
  objectives: [String],
  requirements: [String],
  targetAudience: [String],
  isPublished: {
    type: Boolean,
    default: false
  },
  isFeatured: {
    type: Boolean,
    default: false
  },
  language: {
    type: String,
    default: 'English'
  },
  duration: {
    type: Number, // in hours
    default: 0
  },
  rating: {
    average: { type: Number, default: 0 },
    count: { type: Number, default: 0 }
  },
  studentsCount: {
    type: Number,
    default: 0
  }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

// Virtuals
courseSchema.virtual('lessons', {
  ref: 'Lesson',
  localField: '_id',
  foreignField: 'course'
});

courseSchema.virtual('enrollments', {
  ref: 'Enrollment',
  localField: '_id',
  foreignField: 'course'
});

courseSchema.virtual('reviews', {
  ref: 'Review',
  localField: '_id',
  foreignField: 'course'
});

// Indexes
courseSchema.index({ category: 1, rating: -1 });
courseSchema.index({ instructor: 1 });
courseSchema.index({ isPublished: 1, isFeatured: 1 });

// Middleware to calculate duration
courseSchema.pre('save', async function(next) {
  if (this.isModified('lessons')) {
    const Lesson = mongoose.model('Lesson');
    const lessons = await Lesson.find({ course: this._id });
    this.duration = lessons.reduce((total, lesson) => total + (lesson.duration || 0), 0);
  }
  next();
});

module.exports = mongoose.model('Course', courseSchema);