'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Slider } from '@/components/ui/slider';
import { toast } from 'sonner';
import { THEMES, DIFFICULTIES, getTopicsForGrade, type GradeLevel } from '@/lib/constants/topics';
import { getStandardsForTopicAndGrade, getStandardsSummary, formatStandardCode } from '@/lib/utils/standards';
import { 
  MATHEMATICAL_TOOLS, 
  PROBLEM_SOLVING_STRATEGIES, 
  SCAFFOLDING_LEVELS, 
  REPRESENTATION_TYPES,
  getToolsForTopicAndGrade,
  getStrategiesForGrade,
  getRecommendedTools 
} from '@/lib/constants/pedagogical-tools';

const formSchema = z.object({
  gradeLevel: z.number().min(1).max(6),
  topic: z.string().min(1, 'Please select a topic'),
  difficulty: z.enum(['easy', 'medium', 'hard']),
  problemCount: z.number().min(5).max(20),
  visualTheme: z.enum(['animals', 'space', 'food', 'nature', 'other']),
  mathematicalTools: z.array(z.string()).optional(),
  problemSolvingStrategy: z.string().optional(),
  scaffoldingLevel: z.enum(['none', 'guided', 'heavy']).optional(),
  representationType: z.enum(['concrete', 'pictorial', 'abstract', 'mixed', 'word_problems']).optional(),
  includeThinkingPrompts: z.boolean().optional(),
  includeToolExamples: z.boolean().optional(),
  // Custom format fields
  useCustomFormat: z.boolean().optional(),
  customFormatDescription: z.string().optional(),
  sampleImageUrl: z.string().optional(),
}).refine((data) => {
  // If custom format is enabled, description is required
  if (data.useCustomFormat && !data.customFormatDescription?.trim()) {
    return false;
  }
  return true;
}, {
  message: "Custom format description is required when using custom format",
  path: ["customFormatDescription"]
}).refine((data) => {
  // Custom format description length validation
  if (data.customFormatDescription && data.customFormatDescription.length > 2000) {
    return false;
  }
  return true;
}, {
  message: "Custom format description must be less than 2000 characters",
  path: ["customFormatDescription"]
}).refine((data) => {
  // Custom format description minimum length validation
  if (data.customFormatDescription && data.customFormatDescription.trim().length > 0 && data.customFormatDescription.trim().length < 50) {
    return false;
  }
  return true;
}, {
  message: "Please provide more detail about your desired format (minimum 50 characters)",
  path: ["customFormatDescription"]
});

type FormValues = z.infer<typeof formSchema>;

export default function GeneratePage() {
  const router = useRouter();
  const [isLoading, setIsLoading] = useState(false);
  const [selectedGrade, setSelectedGrade] = useState<GradeLevel>(3);
  const [mounted, setMounted] = useState(false);
  const [isAnalyzingImage, setIsAnalyzingImage] = useState(false);
  const [imageAnalysis, setImageAnalysis] = useState<any>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      gradeLevel: 3,
      topic: 'multiplication-basic',
      difficulty: 'medium',
      problemCount: 10,
      visualTheme: 'animals',
      mathematicalTools: [],
      scaffoldingLevel: 'guided',
      representationType: 'mixed',
      includeThinkingPrompts: false,
      includeToolExamples: true,
      useCustomFormat: false,
      customFormatDescription: '',
      sampleImageUrl: '',
    },
  });

  const availableTopics = getTopicsForGrade(selectedGrade);
  const selectedTopic = form.watch('topic');
  const availableTools = getToolsForTopicAndGrade(selectedTopic, selectedGrade);
  const availableStrategies = getStrategiesForGrade(selectedGrade);
  const recommendedTools = getRecommendedTools(selectedTopic);
  const selectedRepresentation = form.watch('representationType');
  const selectedToolsCount = form.watch('mathematicalTools')?.length || 0;
  const includeToolExamples = form.watch('includeToolExamples');
  const useCustomFormat = form.watch('useCustomFormat');

  // Set default topic when grade changes
  const handleGradeChange = (grade: GradeLevel) => {
    setSelectedGrade(grade);
    const topics = getTopicsForGrade(grade);
    if (topics.length > 0) {
      form.setValue('topic', topics[0].id);
    }
  };

  // Clear tools when abstract representation is selected (unless tool examples are wanted)
  useEffect(() => {
    if (selectedRepresentation === 'abstract') {
      // Only clear tools if user doesn't want tool examples
      if (!includeToolExamples) {
        form.setValue('mathematicalTools', []);
      }
    }
  }, [selectedRepresentation, includeToolExamples, form]);

  // Handle image upload and analysis
  const handleImageUpload = async (file: File) => {
    setIsAnalyzingImage(true);
    try {
      const formData = new FormData();
      formData.append('image', file);
      formData.append('description', form.getValues('customFormatDescription') || '');

      const response = await fetch('/api/analyze-image', {
        method: 'POST',
        body: formData,
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || 'Failed to analyze image');
      }

      const result = await response.json();
      setImageAnalysis(result.analysis);
      
      // Update the form with enhanced description based on image analysis
      const currentDescription = form.getValues('customFormatDescription') || '';
      const enhancedDescription = currentDescription + 
        `\n\n[Image Analysis: ${result.analysis.formatDescription}. Detected features: ${result.analysis.specialFeatures.join(', ')}]`;
      
      form.setValue('customFormatDescription', enhancedDescription);
      form.setValue('sampleImageUrl', result.fileName);
      
      toast.success('Image analyzed successfully! Format description updated.');
    } catch (error) {
      console.error('Image analysis error:', error);
      toast.error(error instanceof Error ? error.message : 'Failed to analyze image');
      form.setValue('sampleImageUrl', '');
    } finally {
      setIsAnalyzingImage(false);
    }
  };

  async function onSubmit(values: FormValues) {
    setIsLoading(true);
    try {
      const response = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(values),
      });

      if (!response.ok) {
        const error = await response.json();

        // Handle authentication error
        if (response.status === 401) {
          toast.error('Please sign in to generate worksheets');
          router.push('/login?returnTo=/generate');
          return;
        }

        throw new Error(error.message || 'Failed to generate worksheet');
      }

      const data = await response.json();

      // Redirect to processing page (keep loading state during redirect)
      router.push(`/generate/${data.id}/processing`);

    } catch (error) {
      console.error('Generation error:', error);
      toast.error(error instanceof Error ? error.message : 'Failed to generate worksheet');
      setIsLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-purple-50">
      <div className="container mx-auto max-w-5xl px-4 py-8 sm:py-12">
        {/* Header Section with Animation */}
        <div
          className={`mb-8 text-center transition-all duration-700 ${
            mounted ? 'translate-y-0 opacity-100' : '-translate-y-4 opacity-0'
          }`}
        >
          <div className="mb-4 inline-flex items-center gap-2 rounded-full bg-blue-100 px-4 py-2 text-sm font-medium text-blue-700">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-blue-500 opacity-75"></span>
              <span className="relative inline-flex h-2 w-2 rounded-full bg-blue-500"></span>
            </span>
            AI-Powered Generation
          </div>
          <h1 className="text-3xl font-bold tracking-tight text-gray-900 sm:text-4xl md:text-5xl">
            Generate Your Worksheet
          </h1>
          <p className="mt-3 text-base text-gray-600 sm:text-lg">
            Customize your math worksheet with the options below
          </p>
        </div>

        {/* Form Card with Animations */}
        <Card
          className={`overflow-hidden border-2 bg-white shadow-2xl transition-all duration-700 ${
            mounted ? 'translate-y-0 opacity-100' : 'translate-y-4 opacity-0'
          }`}
        >
          <CardHeader className="space-y-1 bg-gradient-to-r from-blue-500 to-purple-600 text-white">
            <CardTitle className="text-xl sm:text-2xl text-white">Worksheet Options</CardTitle>
            <CardDescription className="text-sm sm:text-base text-blue-50">
              Select the grade level, topic, and difficulty for your worksheet
            </CardDescription>
          </CardHeader>
          <CardContent className="p-4 sm:p-6">
            <Form {...form}>
              <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6 sm:space-y-8">

                {/* Grade & Topic - Side by Side on Desktop */}
                <div className="grid gap-6 sm:grid-cols-2">
                  {/* Grade Level */}
                  <FormField
                    control={form.control}
                    name="gradeLevel"
                    render={({ field }) => (
                      <FormItem className="group">
                        <FormLabel className="text-base font-semibold text-gray-900">📚 Grade Level</FormLabel>
                        <Select
                          onValueChange={(value) => {
                            const grade = parseInt(value) as GradeLevel;
                            field.onChange(grade);
                            handleGradeChange(grade);
                          }}
                          value={field.value.toString()}
                        >
                          <FormControl>
                            <SelectTrigger className="h-12 bg-white text-gray-900 transition-all hover:border-primary">
                              <SelectValue placeholder="Select grade level" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {[1, 2, 3, 4, 5, 6].map((grade) => (
                              <SelectItem key={grade} value={grade.toString()}>
                                Grade {grade}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  {/* Topic */}
                  <FormField
                    control={form.control}
                    name="topic"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="text-base font-semibold text-gray-900">📖 Topic</FormLabel>
                        <Select onValueChange={field.onChange} value={field.value}>
                          <FormControl>
                            <SelectTrigger className="h-12 bg-white text-gray-900 transition-all hover:border-primary">
                              <SelectValue placeholder="Select a topic" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {availableTopics.map((topic) => (
                              <SelectItem key={topic.id} value={topic.id}>
                                {topic.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        {field.value && (
                          <FormDescription className="text-xs text-gray-600">
                            {availableTopics.find(t => t.id === field.value)?.description}
                          </FormDescription>
                        )}
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                {/* Common Core Standards Preview */}
                {form.watch('topic') && form.watch('gradeLevel') && (
                  <div className="rounded-xl border-2 border-blue-100 bg-gradient-to-br from-blue-50 to-indigo-50 p-4 sm:p-6">
                    <div className="mb-3 flex items-center gap-2">
                      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-500 text-white">
                        <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                        </svg>
                      </div>
                      <h3 className="text-lg font-semibold text-gray-900">📋 Common Core Standards</h3>
                    </div>
                    
                    {(() => {
                      const standards = getStandardsForTopicAndGrade(form.watch('topic'), form.watch('gradeLevel'));
                      const summary = getStandardsSummary(standards);
                      
                      return (
                        <>
                          <p className="mb-3 text-sm text-blue-700 font-medium">{summary}</p>
                          {standards.length > 0 && (
                            <div className="space-y-2">
                              {standards.slice(0, 3).map((standard) => (
                                <div key={standard.code} className="flex items-start gap-3 rounded-lg bg-white p-3 shadow-sm">
                                  <div className="mt-0.5 flex h-6 w-14 items-center justify-center rounded bg-blue-100 text-xs font-mono text-blue-700">
                                    {formatStandardCode(standard.code)}
                                  </div>
                                  <div className="flex-1">
                                    <p className="text-xs text-gray-700 leading-relaxed">{standard.description}</p>
                                    <p className="mt-1 text-xs text-blue-600 font-medium">{standard.domain}</p>
                                  </div>
                                </div>
                              ))}
                              {standards.length > 3 && (
                                <div className="text-center">
                                  <span className="inline-flex items-center rounded-full bg-blue-100 px-3 py-1 text-xs font-medium text-blue-700">
                                    +{standards.length - 3} more standard{standards.length - 3 > 1 ? 's' : ''}
                                  </span>
                                </div>
                              )}
                            </div>
                          )}
                        </>
                      );
                    })()}
                  </div>
                )}

                {/* Difficulty Selector */}
                <FormField
                  control={form.control}
                  name="difficulty"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-base font-semibold text-gray-900">🎯 Difficulty Level</FormLabel>
                      <FormControl>
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                          {DIFFICULTIES.map((diff) => (
                            <button
                              key={diff.id}
                              type="button"
                              onClick={() => field.onChange(diff.id)}
                              className={`group relative overflow-hidden rounded-xl border-2 p-4 text-left transition-all duration-300 sm:p-5 ${
                                field.value === diff.id
                                  ? 'scale-105 border-blue-500 bg-gradient-to-br from-blue-100 to-blue-50 shadow-xl ring-4 ring-blue-200'
                                  : 'border-gray-200 bg-white hover:scale-102 hover:border-blue-300 hover:shadow-lg'
                              }`}
                            >
                              <div className={`absolute right-2 top-2 transition-all duration-300 ${
                                field.value === diff.id ? 'scale-100 opacity-100' : 'scale-0 opacity-0'
                              }`}>
                                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-blue-500 text-white shadow-lg">
                                  <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                                  </svg>
                                </div>
                              </div>
                              <div className={`font-bold text-lg ${field.value === diff.id ? 'text-blue-700' : 'text-gray-900'}`}>{diff.name}</div>
                              <div className="mt-1 text-xs text-gray-600 sm:text-sm">{diff.description}</div>
                              <div className={`mt-3 h-2 w-full overflow-hidden rounded-full bg-gray-200 transition-all duration-300`}>
                                <div className={`h-full rounded-full bg-gradient-to-r from-blue-500 to-purple-500 transition-all duration-500 ${
                                  field.value === diff.id ? 'w-full' : 'w-0'
                                }`}></div>
                              </div>
                            </button>
                          ))}
                        </div>
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* Problem Count Slider */}
                <FormField
                  control={form.control}
                  name="problemCount"
                  render={({ field }) => (
                    <FormItem>
                      <div className="flex items-center justify-between">
                        <FormLabel className="text-base font-semibold text-gray-900">🔢 Number of Problems</FormLabel>
                        <div className="flex h-10 w-16 items-center justify-center rounded-lg bg-gradient-to-br from-blue-500 to-purple-600 text-xl font-bold text-white shadow-md">
                          {field.value}
                        </div>
                      </div>
                      <FormControl>
                        <div className="pt-2">
                          <Slider
                            min={5}
                            max={20}
                            step={1}
                            value={[field.value]}
                            onValueChange={(vals) => field.onChange(vals[0])}
                            className="w-full"
                          />
                          <div className="mt-2 flex justify-between text-xs text-gray-600">
                            <span>5 problems</span>
                            <span>20 problems</span>
                          </div>
                        </div>
                      </FormControl>
                      <FormDescription className="text-gray-600">Choose between 5 and 20 problems</FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* Custom Format Toggle */}
                <FormField
                  control={form.control}
                  name="useCustomFormat"
                  render={({ field }) => (
                    <FormItem className="flex flex-row items-center justify-between rounded-lg border-2 border-purple-200 bg-gradient-to-br from-purple-50 to-indigo-50 p-4">
                      <div className="space-y-0.5">
                        <FormLabel className="text-base font-semibold text-gray-900">
                          ✨ Custom Format Mode
                        </FormLabel>
                        <FormDescription className="text-sm text-gray-600">
                          Describe your own worksheet format or upload a sample image instead of using standard options
                        </FormDescription>
                      </div>
                      <FormControl>
                        <input
                          type="checkbox"
                          checked={field.value}
                          onChange={field.onChange}
                          className="h-5 w-5 rounded border-gray-300 text-purple-600 focus:ring-purple-500"
                        />
                      </FormControl>
                    </FormItem>
                  )}
                />

                {/* Custom Format Description */}
                {useCustomFormat && (
                  <FormField
                    control={form.control}
                    name="customFormatDescription"
                    render={({ field }) => (
                      <FormItem className="space-y-3">
                        <FormLabel className="text-base font-semibold text-gray-900">📝 Describe Your Desired Format</FormLabel>
                        <FormControl>
                          <div className="space-y-3">
                            <textarea
                              {...field}
                              placeholder="Describe how you want your worksheet to look. For example: 'I want problems arranged in 3 columns with extra space for showing work. Include a header section for student name and date. Make problems larger with more spacing between them...'"
                              className="min-h-[120px] w-full rounded-lg border-2 border-purple-200 bg-white p-4 text-sm text-gray-900 placeholder:text-gray-500 focus:border-purple-400 focus:ring-2 focus:ring-purple-200"
                              maxLength={2000}
                            />
                            <div className="flex justify-between text-xs text-gray-600">
                              <span>Minimum 50 characters for detailed description</span>
                              <span>{field.value?.length || 0}/2000</span>
                            </div>
                          </div>
                        </FormControl>
                        <FormDescription className="text-sm text-gray-600">
                          Be specific about layout, spacing, visual elements, and any special features you want. The more detail, the better the result!
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                )}

                {/* Sample Image Upload */}
                {useCustomFormat && (
                  <FormField
                    control={form.control}
                    name="sampleImageUrl"
                    render={({ field }) => (
                      <FormItem className="space-y-3">
                        <FormLabel className="text-base font-semibold text-gray-900">📷 Upload Sample Worksheet (Optional)</FormLabel>
                        <FormControl>
                          <div className="space-y-4">
                            <div className="rounded-lg border-2 border-dashed border-purple-200 bg-purple-50 p-6 text-center">
                              <input
                                type="file"
                                accept="image/*"
                                onChange={async (e) => {
                                  const file = e.target.files?.[0];
                                  if (file) {
                                    await handleImageUpload(file);
                                  }
                                }}
                                className="hidden"
                                id="sample-image-upload"
                                disabled={isAnalyzingImage}
                              />
                              <label
                                htmlFor="sample-image-upload"
                                className="cursor-pointer space-y-2 block"
                              >
                                <div className="text-4xl">
                                  {isAnalyzingImage ? '🔄' : '📷'}
                                </div>
                                <p className="text-sm font-medium text-purple-700">
                                  {isAnalyzingImage 
                                    ? 'Analyzing image...' 
                                    : field.value 
                                      ? `Analyzed: ${field.value}` 
                                      : 'Click to upload sample worksheet image'
                                  }
                                </p>
                                <p className="text-xs text-purple-600">
                                  {isAnalyzingImage 
                                    ? 'Claude is analyzing your image to understand the format...'
                                    : 'Upload an example of the worksheet format you want (PNG, JPG, PDF)'
                                  }
                                </p>
                              </label>
                            </div>
                            {field.value && !isAnalyzingImage && (
                              <div className="space-y-3">
                                <div className="flex items-center justify-between rounded-lg bg-green-50 border border-green-200 p-3">
                                  <div className="flex items-center space-x-2">
                                    <div className="w-4 h-4 bg-green-500 rounded-full"></div>
                                    <span className="text-sm font-medium text-green-700">Image analyzed: {field.value}</span>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      field.onChange('');
                                      setImageAnalysis(null);
                                    }}
                                    className="text-green-600 hover:text-green-800 text-sm font-medium"
                                  >
                                    Remove
                                  </button>
                                </div>
                                
                                {imageAnalysis && (
                                  <div className="rounded-lg bg-blue-50 border border-blue-200 p-4">
                                    <h4 className="text-sm font-semibold text-blue-800 mb-2">📊 Analysis Results</h4>
                                    <div className="space-y-2 text-xs text-blue-700">
                                      <div><strong>Layout:</strong> {imageAnalysis.layout}</div>
                                      <div><strong>Detected Features:</strong> {imageAnalysis.specialFeatures.join(', ') || 'None'}</div>
                                      <div><strong>Suggested Visual Aids:</strong> {imageAnalysis.suggestedVisualAids.join(', ') || 'Standard'}</div>
                                    </div>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        </FormControl>
                        <FormDescription className="text-sm text-gray-600">
                          Upload a sample worksheet image to help Claude understand your desired format better. The AI will analyze the layout, spacing, and visual elements.
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                )}

                {!useCustomFormat && (
                  <>
                    {/* Visual Theme Selector */}
                <FormField
                  control={form.control}
                  name="visualTheme"
                  render={({ field }) => (
                    <FormItem className="space-y-3">
                      <FormLabel className="block text-base font-semibold text-gray-900 mb-3">🎨 Visual Theme</FormLabel>
                      <FormControl>
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5">
                          {THEMES.map((theme) => (
                            <button
                              key={theme.id}
                              type="button"
                              onClick={() => field.onChange(theme.id)}
                              className={`group relative flex flex-col items-center gap-3 rounded-xl border-2 p-4 transition-all duration-300 sm:p-5 ${
                                field.value === theme.id
                                  ? 'scale-110 border-blue-500 bg-gradient-to-br from-blue-100 to-blue-50 shadow-xl ring-4 ring-blue-200'
                                  : 'border-gray-200 bg-white hover:scale-105 hover:border-blue-300 hover:shadow-lg'
                              }`}
                            >
                              <div className={`absolute right-1 top-1 transition-all duration-300 ${
                                field.value === theme.id ? 'scale-100 opacity-100' : 'scale-0 opacity-0'
                              }`}>
                                <div className="flex h-7 w-7 items-center justify-center rounded-full bg-blue-500 text-white shadow-lg">
                                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                                  </svg>
                                </div>
                              </div>
                              <span className={`text-4xl transition-all group-hover:scale-110 ${
                                field.value === theme.id ? 'scale-110' : ''
                              }`}>
                                {theme.emoji}
                              </span>
                              <span className={`text-center text-xs font-semibold sm:text-sm ${
                                field.value === theme.id ? 'text-blue-700' : 'text-gray-900'
                              }`}>
                                {theme.name}
                              </span>
                            </button>
                          ))}
                        </div>
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* Mathematical Tools Selection */}
                <FormField
                  control={form.control}
                  name="mathematicalTools"
                  render={({ field }) => (
                    <FormItem className="space-y-3">
                      <FormLabel className="block text-base font-semibold text-gray-900 mb-3">🧮 Mathematical Tools</FormLabel>
                      <FormDescription className="text-sm text-gray-600">
                        {selectedRepresentation === 'abstract' && !includeToolExamples ? (
                          <span className="text-yellow-600 font-medium">
                            Tools are disabled when using abstract representation without tool examples
                          </span>
                        ) : selectedRepresentation === 'abstract' && includeToolExamples ? (
                          <span className="text-blue-600 font-medium">
                            Tools enabled for educational examples (problems will still use abstract representation)
                          </span>
                        ) : recommendedTools.length > 0 && (
                          <span className="text-blue-600 font-medium">
                            Recommended: {recommendedTools.map(id => MATHEMATICAL_TOOLS.find(t => t.id === id)?.name).join(', ')}
                          </span>
                        )}
                      </FormDescription>
                      <FormControl>
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                          {availableTools.map((tool) => (
                            <button
                              key={tool.id}
                              type="button"
                              disabled={selectedRepresentation === 'abstract' && !includeToolExamples}
                              onClick={() => {
                                if (selectedRepresentation === 'abstract' && !includeToolExamples) return;
                                const current = field.value || [];
                                const isSelected = current.includes(tool.id);
                                const updated = isSelected 
                                  ? current.filter(id => id !== tool.id)
                                  : [...current, tool.id];
                                field.onChange(updated);
                              }}
                              className={`group relative flex flex-col items-center gap-2 rounded-xl border-2 p-4 text-left transition-all duration-300 ${
                                selectedRepresentation === 'abstract' && !includeToolExamples
                                  ? 'cursor-not-allowed border-gray-100 bg-gray-50 opacity-50'
                                  : (field.value || []).includes(tool.id)
                                    ? 'scale-105 border-blue-500 bg-gradient-to-br from-blue-100 to-blue-50 shadow-xl ring-4 ring-blue-200'
                                    : 'border-gray-200 bg-white hover:scale-102 hover:border-blue-300 hover:shadow-lg'
                              }`}
                            >
                              <div className={`absolute right-1 top-1 transition-all duration-300 ${
                                (field.value || []).includes(tool.id) ? 'scale-100 opacity-100' : 'scale-0 opacity-0'
                              }`}>
                                <div className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-500 text-white shadow-lg">
                                  <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                                  </svg>
                                </div>
                              </div>
                              <span className="text-2xl">{tool.icon}</span>
                              <span className={`text-center text-xs font-semibold ${
                                (field.value || []).includes(tool.id) ? 'text-blue-700' : 'text-gray-900'
                              }`}>
                                {tool.name}
                              </span>
                              <span className="text-center text-xs text-gray-600">{tool.description}</span>
                            </button>
                          ))}
                        </div>
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* Problem-Solving Strategy */}
                <FormField
                  control={form.control}
                  name="problemSolvingStrategy"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-base font-semibold text-gray-900">🎯 Problem-Solving Focus</FormLabel>
                      <Select onValueChange={field.onChange} value={field.value}>
                        <FormControl>
                          <SelectTrigger className="h-12 bg-white text-gray-900 transition-all hover:border-primary">
                            <SelectValue placeholder="Choose a problem-solving approach" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value="none">No specific focus</SelectItem>
                          {availableStrategies.map((strategy) => (
                            <SelectItem key={strategy.id} value={strategy.id}>
                              {strategy.icon} {strategy.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {field.value && field.value !== 'none' && (
                        <FormDescription className="text-xs text-gray-600">
                          {availableStrategies.find(s => s.id === field.value)?.description}
                        </FormDescription>
                      )}
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* Advanced Options */}
                <div className="grid gap-6 sm:grid-cols-2">
                  {/* Scaffolding Level */}
                  <FormField
                    control={form.control}
                    name="scaffoldingLevel"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="text-base font-semibold text-gray-900">🏗️ Support Level</FormLabel>
                        <Select onValueChange={field.onChange} value={field.value}>
                          <FormControl>
                            <SelectTrigger className="h-12 bg-white text-gray-900 transition-all hover:border-primary">
                              <SelectValue placeholder="Choose support level" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {SCAFFOLDING_LEVELS.map((level) => (
                              <SelectItem key={level.id} value={level.id}>
                                {level.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        {field.value && (
                          <FormDescription className="text-xs text-gray-600">
                            {SCAFFOLDING_LEVELS.find(l => l.id === field.value)?.description}
                          </FormDescription>
                        )}
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  {/* Representation Type */}
                  <FormField
                    control={form.control}
                    name="representationType"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="text-base font-semibold text-gray-900">🔄 Problem Type</FormLabel>
                        <Select onValueChange={field.onChange} value={field.value}>
                          <FormControl>
                            <SelectTrigger className="h-12 bg-white text-gray-900 transition-all hover:border-primary">
                              <SelectValue placeholder="Choose problem type" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {REPRESENTATION_TYPES.map((type) => (
                              <SelectItem key={type.id} value={type.id} className="py-3">
                                <div className="flex flex-col">
                                  <span className="font-medium">{type.name}</span>
                                  <span className="text-xs text-gray-500 mt-1">{type.description}</span>
                                </div>
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        {field.value && (
                          <FormDescription className="text-xs text-gray-600">
                            {REPRESENTATION_TYPES.find(t => t.id === field.value)?.description}
                          </FormDescription>
                        )}
                        {selectedRepresentation === 'abstract' && selectedToolsCount > 0 && (
                          <div className="mt-2 rounded-md bg-blue-50 p-2 text-xs">
                            <p className="text-blue-800">
                              <span className="font-semibold">ℹ️ Note:</span> Numbers Only focuses on pure mathematical computation. 
                              {includeToolExamples 
                                ? 'Tool examples will be shown for educational reference, but problems will focus on numbers and symbols.'
                                : 'Mathematical tools will not be used in the problems.'
                              }
                            </p>
                          </div>
                        )}
                        {selectedRepresentation === 'word_problems' && selectedToolsCount > 0 && (
                          <div className="mt-2 rounded-md bg-green-50 p-2 text-xs">
                            <p className="text-green-800">
                              <span className="font-semibold">ℹ️ Note:</span> Word Problems Only focuses on story-based contexts and scenarios. 
                              {includeToolExamples 
                                ? 'Tool examples will be shown for educational reference, but all problems will be story-based word problems.'
                                : 'Selected tools will be integrated into word problem contexts.'
                              }
                            </p>
                          </div>
                        )}
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                {/* Include Thinking Prompts */}
                <FormField
                  control={form.control}
                  name="includeThinkingPrompts"
                  render={({ field }) => (
                    <FormItem className="flex flex-row items-center justify-between rounded-lg border p-4">
                      <div className="space-y-0.5">
                        <FormLabel className="text-base font-semibold text-gray-900">
                          💭 Include "Explain Your Thinking" Prompts
                        </FormLabel>
                        <FormDescription className="text-sm text-gray-600">
                          Add sections for students to explain their reasoning and problem-solving process
                        </FormDescription>
                      </div>
                      <FormControl>
                        <input
                          type="checkbox"
                          checked={field.value}
                          onChange={field.onChange}
                          className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                        />
                      </FormControl>
                    </FormItem>
                  )}
                />

                {/* Include Tool Usage Examples */}
                <FormField
                  control={form.control}
                  name="includeToolExamples"
                  render={({ field }) => (
                    <FormItem className="flex flex-row items-center justify-between rounded-lg border p-4">
                      <div className="space-y-0.5">
                        <FormLabel className="text-base font-semibold text-gray-900">
                          📚 Include Tool Usage Examples
                        </FormLabel>
                        <FormDescription className="text-sm text-gray-600">
                          Show students step-by-step examples of how to use selected mathematical tools
                        </FormDescription>
                      </div>
                      <FormControl>
                        <input
                          type="checkbox"
                          checked={field.value}
                          onChange={field.onChange}
                          className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                        />
                      </FormControl>
                    </FormItem>
                  )}
                />
                  </>
                )}

                {/* Submit Button */}
                <div className="pt-4">
                  <Button
                    type="submit"
                    size="lg"
                    className="group relative w-full overflow-hidden bg-gradient-to-r from-blue-500 to-purple-600 text-base font-semibold shadow-lg transition-all hover:shadow-2xl hover:scale-105 sm:text-lg"
                    disabled={isLoading}
                  >
                    <div className="absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/30 to-transparent transition-transform duration-700 group-hover:translate-x-full"></div>
                    {isLoading ? (
                      <>
                        <svg className="mr-2 h-5 w-5 animate-spin" viewBox="0 0 24 24">
                          <circle
                            className="opacity-25"
                            cx="12"
                            cy="12"
                            r="10"
                            stroke="currentColor"
                            strokeWidth="4"
                            fill="none"
                          />
                          <path
                            className="opacity-75"
                            fill="currentColor"
                            d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                          />
                        </svg>
                        Generating Your Worksheet...
                      </>
                    ) : (
                      <>
                        <svg className="mr-2 h-5 w-5 transition-transform group-hover:scale-110" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                        </svg>
                        Generate Worksheet
                      </>
                    )}
                  </Button>
                  <p className="mt-3 text-center text-xs text-gray-600">
                    ⚡ Usually ready in 10-30 seconds
                  </p>
                </div>
              </form>
            </Form>
          </CardContent>
        </Card>

        {/* Trust Indicators */}
        <div
          className={`mt-8 grid grid-cols-2 gap-4 sm:grid-cols-4 transition-all duration-700 delay-300 ${
            mounted ? 'translate-y-0 opacity-100' : 'translate-y-4 opacity-0'
          }`}
        >
          <div className="rounded-lg border border-gray-200 bg-white p-4 text-center shadow-sm">
            <div className="text-2xl font-bold text-blue-600">78+</div>
            <div className="text-xs text-gray-600">Topics</div>
          </div>
          <div className="rounded-lg border border-gray-200 bg-white p-4 text-center shadow-sm">
            <div className="text-2xl font-bold text-blue-600">6</div>
            <div className="text-xs text-gray-600">Grade Levels</div>
          </div>
          <div className="rounded-lg border border-gray-200 bg-white p-4 text-center shadow-sm">
            <div className="text-2xl font-bold text-blue-600">5</div>
            <div className="text-xs text-gray-600">Themes</div>
          </div>
          <div className="rounded-lg border border-gray-200 bg-white p-4 text-center shadow-sm">
            <div className="text-2xl font-bold text-blue-600">AI</div>
            <div className="text-xs text-gray-600">Powered</div>
          </div>
        </div>
      </div>
    </div>
  );
}
