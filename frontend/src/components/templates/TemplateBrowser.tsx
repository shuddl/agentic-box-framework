"use client";

import { useTemplates, Template } from "@/lib/hooks/useTemplates";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useState } from "react";

export function TemplateBrowser() {
  const [templateType, setTemplateType] = useState<'project' | 'task' | undefined>();
  const { templates, isLoading, error } = useTemplates(templateType);
  const [searchTerm, setSearchTerm] = useState('');

  const filteredTemplates = templates.filter(template =>
    template.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    template.description.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div className="container mx-auto py-8">
      <div className="flex justify-between items-center mb-8">
        <h1 className="text-3xl font-bold">Explore Templates</h1>
        <Button>Create your own template</Button>
      </div>
      <div className="flex gap-4 mb-8">
        <Input
          placeholder="Search templates..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="max-w-sm"
        />
        <Select onValueChange={(value) => setTemplateType(value as any)}>
          <SelectTrigger className="w-[180px]">
            <SelectValue placeholder="Filter by type" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="project">Projects</SelectItem>
            <SelectItem value="task">Tasks</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {isLoading && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
          {[...Array(6)].map((_, i) => (
            <Card key={i}>
              <CardHeader>
                <div className="h-6 bg-gray-200 rounded-md w-3/4"></div>
                <div className="h-4 bg-gray-200 rounded-md w-1/2"></div>
              </CardHeader>
              <CardContent>
                <div className="h-4 bg-gray-200 rounded-md"></div>
                <div className="h-4 bg-gray-200 rounded-md mt-2"></div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {error && <p className="text-red-500">{error.message}</p>}

      {!isLoading && !error && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
          {filteredTemplates.map((template) => (
            <Card key={template.id} className="hover:shadow-lg transition-shadow">
              <CardHeader>
                <div className="flex justify-between items-start">
                  <CardTitle className="text-xl">{template.icon_emoji} {template.name}</CardTitle>
                  <span className="text-sm text-gray-500">{template.category}</span>
                </div>
                <CardDescription>{template.tagline}</CardDescription>
              </CardHeader>
              <CardContent>
                <p className="text-sm text-gray-600 h-20 overflow-hidden">{template.description}</p>
                <div className="flex justify-between items-center mt-4">
                  <span className="text-sm text-gray-500">{template.difficulty}</span>
                  <span className="text-sm text-gray-500">{template.usage_count} uses</span>
                </div>
                <Button className="w-full mt-4">Use Template</Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
